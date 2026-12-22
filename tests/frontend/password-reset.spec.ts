import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures';
import { account, testPassword } from './helpers';

const storage = join(process.cwd(), 'backend', 'storage');

/** The newest email the test server wrote for this address. */
function latestEmail(to: string) {
  const files = readdirSync(storage)
    .filter((dir) => dir.startsWith('tests-'))
    .flatMap((dir) => {
      const outbox = join(storage, dir, 'outbox');
      try {
        return readdirSync(outbox).map((name) => join(outbox, name));
      } catch {
        return [];
      }
    })
    .map((file) => ({ file, mail: JSON.parse(readFileSync(file, 'utf-8')) }))
    .filter(({ mail }) => mail.to === to)
    .sort((a, b) => statSync(b.file).mtimeMs - statSync(a.file).mtimeMs);
  return files[0]?.mail as { to: string; subject: string; text: string } | undefined;
}

async function signOut(page: import('@playwright/test').Page) {
  const csrf = (await (await page.request.get('/api/session')).json()).csrf_token;
  await page.request.post('/api/auth/logout', { headers: { 'X-CSRF-Token': csrf }, data: {} });
}

test('a forgotten password is reset from a one-time emailed link', async ({ page }) => {
  const { email } = await account(page);
  await signOut(page);
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  // The sign-in form has an email field too: wait for the reset page before typing.
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: /Send reset link/ }).click();
  await expect(page.getByRole('status')).toContainText('If there is an account for that email');

  let mail = latestEmail(email);
  await expect.poll(() => (mail = latestEmail(email))).toBeTruthy();
  expect(mail!.subject).toBe('Reset your Itinerary password');
  const link = mail!.text.match(/https?:\/\/\S+\/reset-password#token=[A-Za-z0-9_-]{43}/)?.[0];
  expect(link).toBeTruthy();

  await page.goto(link!);
  await page.getByLabel('New password').fill('short');
  await page.getByRole('button', { name: /Save and sign in/ }).click();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();
  await page.getByLabel('New password').fill('A-brand-new-phrase-2027');
  await page.getByRole('button', { name: /Save and sign in/ }).click();
  await expect(page).toHaveURL(/\/my-trips$/);
  await expect(page.getByRole('heading', { name: 'My trips', exact: true })).toBeVisible();

  // The link works once, and only the new password signs in.
  await signOut(page);
  await page.goto(link!);
  await page.getByLabel('New password').fill('Another-new-phrase-2028');
  await page.getByRole('button', { name: /Save and sign in/ }).click();
  await expect(page.getByText('This reset link has expired or was already used.')).toBeVisible();
  const csrf = (await (await page.request.get('/api/session')).json()).csrf_token;
  const login = (password: string) =>
    page.request.post('/api/auth/login', {
      headers: { 'X-CSRF-Token': csrf },
      data: { email, password },
    });
  expect((await login(testPassword)).status()).toBe(401);
  expect((await login('A-brand-new-phrase-2027')).status()).toBe(200);
});

test('reset requests never reveal whether an account exists', async ({ page }) => {
  const csrf = (await (await page.request.get('/api/session')).json()).csrf_token;
  const ask = (email: string) =>
    page.request.post('/api/auth/forgot', { headers: { 'X-CSRF-Token': csrf }, data: { email } });
  const nobody = `nobody-${crypto.randomUUID()}@example.test`;
  const reply = await ask(nobody);
  expect(reply.status()).toBe(200);
  expect((await reply.json()).message).toContain('If there is an account for that email');
  expect(latestEmail(nobody)).toBeUndefined();
  expect((await ask('not-an-email')).status()).toBe(422);
  const bad = await page.request.post('/api/auth/reset', {
    headers: { 'X-CSRF-Token': csrf },
    data: { token: 'A'.repeat(43), password: 'Long-enough-phrase-2027' },
  });
  expect(bad.status()).toBe(410);
});

test('a new account is reminded to confirm its email until the emailed link is opened', async ({
  page,
}) => {
  const { email } = await account(page);
  await page.goto('/my-trips');
  const banner = page.getByRole('region', { name: 'Confirm your email' });
  await expect(banner).toContainText(`we sent a link to ${email}`);
  const first = latestEmail(email);
  expect(first?.subject).toBe('Confirm your Itinerary email');

  // A new link replaces the old one.
  await banner.getByRole('button', { name: 'Send a new link' }).click();
  await expect(banner.getByRole('status')).toContainText(`We sent a new link to ${email}`);
  await expect.poll(() => latestEmail(email)?.text).not.toBe(first?.text);
  const link = (mail: { text: string } | undefined) =>
    new URL(mail!.text.match(/https?:\/\/\S+/)![0]).pathname +
    new URL(mail!.text.match(/https?:\/\/\S+/)![0]).hash;
  await page.goto(link(first));
  await expect(page.getByRole('alert')).toContainText('expired or was already used');

  await page.goto(link(latestEmail(email)));
  await expect(page.getByRole('status')).toHaveText('Your email is confirmed. Thank you.');
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(banner).toHaveCount(0);
  await page.goto('/account');
  await page.goto('/account/settings');
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Confirm your email' })).toHaveCount(0);
});
