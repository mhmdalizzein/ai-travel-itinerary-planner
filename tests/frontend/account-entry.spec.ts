import { test, expect } from './fixtures';
import { chatChange } from './helpers';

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
  if (await page.getByLabel('Confirm password').count())
    await page.getByLabel('Confirm password').fill('short');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByText('Use at least 8 characters.', { exact: true })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByLabel('Confirm password').fill(`${testPassword}x`);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByText('The passwords do not match.', { exact: true })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  if (await page.getByLabel('Confirm password').count())
    await page.getByLabel('Confirm password').fill(testPassword);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/USD 180$/);
  const session = await (await page.request.get('/api/session')).json();
  expect(session.user.email).toBe(email);
  const data = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(data).not.toContain(testPassword);
});
test('opening sign-in while already signed in keeps the current itinerary', async ({ page }) => {
  await account(page);
  await page.goto('/example');
  await chatChange(page, 'Rename trip to ' + 'My unsaved title');
  await page.goto('/login');
  await page.getByRole('link', { name: 'Continue planning', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My unsaved title', exact: true })).toBeVisible();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/USD 180$/);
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
    await page.goto('/example', { waitUntil: 'domcontentloaded' });
    release();
    await expect(page.getByTestId('itinerary-total')).toHaveText(/USD 180$/);
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toHaveCount(0);
  } finally {
    release();
  }
});
