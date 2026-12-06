import { test, expect } from '@playwright/test';
import { accountEntry } from '../../frontend/src/account-entry';

test('account choices are visible and guest mode needs an explicit choice', async ({ page }) => {
  await page.goto('/');
  const header = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(header.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Create account', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem('itinerary.guest.session.v1')),
  ).toBeNull();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await expect(page.getByLabel('Your name')).toBeVisible();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toBeVisible();
  await expect(page.getByText('Guest mode', { exact: true })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
});

test('registration validates fields and never fakes a login or stores credentials', async ({
  page,
}) => {
  const api: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/')) api.push(r.url());
  });
  await page.goto('/#/register?next=example');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByLabel('Your name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Your name').fill('Test Traveler');
  await page.getByLabel('Email address').fill('traveler@example.test');
  await page.getByLabel('Password', { exact: true }).fill('A long sample password 2027');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('not available on this site yet');
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Email address')).toHaveValue('traveler@example.test');
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain('traveler@example.test');
  expect(stored).not.toContain('A long sample password');
  expect(api).toEqual([]);
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
});

test('guests can open sign-in and return without losing their itinerary', async ({ page }) => {
  await page.goto('/#/login?next=example');
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill('My Rome plan');
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Sign in', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email address').fill('traveler@example.test');
  await page.getByLabel('Password', { exact: true }).fill('sample login password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('not available');
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await page.getByRole('link', { name: 'Continue itinerary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Rome plan', exact: true })).toBeVisible();
});

test('account entry accepts only known local destinations', () => {
  for (const next of [
    'https://example.com',
    '//example.com',
    '__proto__',
    'constructor',
    '/budget',
  ]) {
    const entry = accountEntry(new URLSearchParams({ next }));
    expect(entry.destination).toBe('/workspace');
    expect(entry.guestPath).toBe('/start?goal=workspace');
  }
  expect(accountEntry(new URLSearchParams('next=trips')).destination).toBe('/my-trips');
  expect(accountEntry(new URLSearchParams('next=details')).query).toBe('?next=details');
});

test('an early homepage click waits for a returning guest session', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('itinerary.guest.session.v1', 'active'));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/src\/demo\/api\.ts(?:\?|$)/, async (route) => {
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
