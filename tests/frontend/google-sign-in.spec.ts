import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// The test server trusts the keys in this file instead of Google's published keys,
// so these tests exercise the real signature, issuer, audience and expiry checks.
const CERTS = resolve('backend/storage/google-test-certs.json');
const CLIENT = 'itinerary-test.apps.googleusercontent.com';
const trusted = generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });

test.beforeAll(() => {
  mkdirSync(dirname(CERTS), { recursive: true });
  const jwk = trusted.publicKey.export({ format: 'jwk' });
  writeFileSync(CERTS, JSON.stringify({ keys: [{ ...jwk, kid: 'test-key', alg: 'RS256' }] }));
});

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(claims: Record<string, unknown> = {}, key: KeyObject = trusted.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const body = encode({
    iss: 'https://accounts.google.com',
    aud: CLIENT,
    sub: `${Date.now()}${Math.floor(Math.random() * 1e6)}`,
    email: `google-${crypto.randomUUID()}@example.test`,
    email_verified: true,
    name: 'Layla Haddad',
    iat: now,
    exp: now + 3600,
    ...claims,
  });
  const data = `${encode({ alg: 'RS256', kid: 'test-key', typ: 'JWT' })}.${body}`;
  return `${data}.${sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')}`;
}

/** Stands in for Google's script: its button hands the page a prepared credential. */
async function fakeGoogle(page: Page, credential: string) {
  await page.route('https://accounts.google.com/gsi/client*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.google = { accounts: { id: {
        initialize(o) { window.__google = o; },
        renderButton(el) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = 'Continue with Google';
          b.onclick = () => window.__google.callback({ credential: ${JSON.stringify(credential)} });
          el.append(b);
        } } } };`,
    }),
  );
}

async function google(page: Page, credential: string) {
  const session = await (await page.request.get('/api/session')).json();
  return page.request.post('/api/auth/google', {
    headers: { 'X-CSRF-Token': session.csrf_token },
    data: { credential },
  });
}

test('Continue with Google creates an account and signs the traveller in', async ({ page }) => {
  const email = `google-${crypto.randomUUID()}@example.test`;
  await fakeGoogle(page, token({ email }));
  // Google is on Sign in too: an account made with Google has no password to type.
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await page.goto('/register');
  await expect(page.getByText('or use your email')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).not.toHaveURL(/\/register/);
  const session = await (await page.request.get('/api/session')).json();
  expect(session.user).toMatchObject({ email, full_name: 'Layla Haddad' });
  expect(session.google_client_id).toBe(CLIENT);
});

test('Google links to an existing email account instead of creating a second one', async ({
  page,
}) => {
  const email = `linked-${crypto.randomUUID()}@example.test`;
  const csrf = (await (await page.request.get('/api/session')).json()).csrf_token;
  const created = await page.request.post('/api/auth/register', {
    headers: { 'X-CSRF-Token': csrf },
    data: { full_name: 'Email first', email, password: 'Linked-account-check-2026' },
  });
  const original = (await created.json()).user.user_id;
  const csrf2 = (await (await page.request.get('/api/session')).json()).csrf_token;
  await page.request.post('/api/auth/logout', { headers: { 'X-CSRF-Token': csrf2 }, data: {} });
  const sub = `sub-${Date.now()}`;
  const first = await google(page, token({ email: email.toUpperCase(), sub }));
  expect(first.status(), await first.text()).toBe(200);
  expect((await first.json()).user).toMatchObject({ user_id: original, full_name: 'Email first' });
  const csrf3 = (await (await page.request.get('/api/session')).json()).csrf_token;
  await page.request.post('/api/auth/logout', { headers: { 'X-CSRF-Token': csrf3 }, data: {} });
  // The same Google account signs in again; a different Google account cannot take the email.
  expect((await (await google(page, token({ email, sub }))).json()).user.user_id).toBe(original);
  const csrf4 = (await (await page.request.get('/api/session')).json()).csrf_token;
  await page.request.post('/api/auth/logout', { headers: { 'X-CSRF-Token': csrf4 }, data: {} });
  expect((await google(page, token({ email, sub: `other-${sub}` }))).status()).toBe(409);
});

test('someone who registered an email they never confirmed loses it when its owner uses Google', async ({
  page,
  browser,
}) => {
  const email = `squatted-${crypto.randomUUID()}@example.test`;
  const password = `Squatter-${crypto.randomUUID()}`;
  // Another person registers the owner's address first and stays signed in.
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const csrf = (await (await other.request.get('/api/session')).json()).csrf_token;
  const created = await other.request.post('/api/auth/register', {
    headers: { 'X-CSRF-Token': csrf },
    data: { full_name: 'Not the owner', email, password },
  });
  expect(created.status()).toBe(201);
  expect((await created.json()).user.email_verified).toBe(false);

  // The owner proves the address with Google.
  const owner = await google(page, token({ email }));
  expect(owner.status(), await owner.text()).toBe(200);
  expect((await (await page.request.get('/api/session')).json()).user.email).toBe(email);

  // The other person's open session is over, and their password no longer works.
  expect((await (await other.request.get('/api/session')).json()).user).toBeNull();
  expect((await other.request.get('/api/trips')).status()).toBe(401);
  const again = (await (await other.request.get('/api/session')).json()).csrf_token;
  const login = await other.request.post('/api/auth/login', {
    headers: { 'X-CSRF-Token': again },
    data: { email, password },
  });
  expect(login.status()).toBe(401);
  await other.close();
});

test('forged, expired, foreign and unverified Google tokens are refused', async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  const refused: [string, number][] = [
    [token({}, stranger.privateKey), 401],
    [token({ aud: 'someone-else.apps.googleusercontent.com' }), 401],
    [token({ iss: 'https://evil.example' }), 401],
    [token({ exp: now - 600 }), 401],
    [token({ email_verified: false }), 403],
    [
      token().replace(/\.[^.]+\./, `.${encode({ aud: CLIENT, sub: 'x', email: 'a@b.test' })}.`),
      401,
    ],
    ['not-a-token-at-all-but-long-enough', 401],
  ];
  for (const [credential, status] of refused) {
    const response = await google(page, credential);
    expect(response.status(), `${status} for ${credential.slice(0, 20)}`).toBe(status);
  }
  expect((await (await page.request.get('/api/session')).json()).user).toBeNull();
  const noCsrf = await page.request.post('/api/auth/google', { data: { credential: token() } });
  expect(noCsrf.status()).toBe(403);
});

test('a failed Google sign-in keeps the email form usable', async ({ page }) => {
  await fakeGoogle(page, token({ exp: 1 }));
  await page.goto('/register');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.getByRole('alert')).toContainText('could not be verified');
  await expect(page.getByLabel('Email address')).toBeEnabled();
});

test('an account made with Google comes back through Sign in', async ({ page }) => {
  const email = `returning-${crypto.randomUUID()}@example.test`;
  await fakeGoogle(page, token({ email }));
  await page.goto('/register');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).not.toHaveURL(/\/register/);
  const first = (await (await page.request.get('/api/session')).json()).user.user_id;
  const csrf = (await (await page.request.get('/api/session')).json()).csrf_token;
  await page.request.post('/api/auth/logout', { headers: { 'X-CSRF-Token': csrf }, data: {} });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  const again = (await (await page.request.get('/api/session')).json()).user;
  expect(again).toMatchObject({ user_id: first, email });
});
