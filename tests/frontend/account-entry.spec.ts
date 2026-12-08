import { test, expect } from '@playwright/test';
import { accountEntry } from '../../frontend/src/account-entry';
import { account, testPassword } from './helpers';
test('sign-in is primary and registration is offered inside it', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Create account', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'My trips', exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByText('Continue as guest', { exact: true })).toHaveCount(0);
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await expect(page.getByLabel('Your name')).toBeVisible();
});
test('registration validates fields, creates a real session and never stores credentials in web storage', async ({
  page,
}) => {
  await page.goto('/register?next=example');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByLabel('Your name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Your name').fill('Account check');
  const email = `validation-${crypto.randomUUID()}@example.test`;
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByText('Use at least 12 characters.', { exact: true })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
  const session = await (await page.request.get('/api/session')).json();
  expect(session.user.email).toBe(email);
  const data = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(data).not.toContain(testPassword);
});
test('opening sign-in while already signed in keeps the current itinerary', async ({ page }) => {
  await account(page);
  await page.goto('/example');
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill('My unsaved title');
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Continue planning', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My unsaved title', exact: true })).toBeVisible();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
});
test('account entry accepts only known local destinations', () => {
  for (const next of [
    'https://example.com',
    '//example.com',
    '__proto__',
    'constructor',
    '/budget',
  ])
    expect(accountEntry(new URLSearchParams({ next })).destination).toBe('/my-trips');
  expect(accountEntry(new URLSearchParams('next=trips')).destination).toBe('/my-trips');
  expect(accountEntry(new URLSearchParams('next=details')).query).toBe('?next=details');
  expect(accountEntry(new URLSearchParams('next=example')).destination).toBe('/start?goal=example');
});
test('an early homepage click waits for the returning account session', async ({ page }) => {
  await account(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/session$/, async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
    release();
    await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toHaveCount(0);
  } finally {
    release();
  }
});
