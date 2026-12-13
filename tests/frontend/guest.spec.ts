import { openManualFields } from './helpers';
import { test, expect, type Page } from '@playwright/test';
import { createRomePlan } from '../../frontend/src/demo/rome';
import { account, testPassword, savedTrips } from './helpers';
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });
async function example(page: Page) {
  await account(page);
  await page.goto('/example');
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
}
test('visitors can plan while trip history requires account sign-in', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toBeVisible();
  await expect(nav(page).getByRole('link', { name: 'My trips', exact: true })).toHaveCount(0);
  await page.goto('/my-trips');
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByText('Guest mode', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Continue as guest', { exact: true })).toHaveCount(0);
  expect((await page.request.get('/api/trips')).status()).toBe(401);
});
test('account entry redirects a signed-in user without discarding the open draft', async ({
  page,
}) => {
  await example(page);
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill('A draft worth keeping');
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'My trips', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue planning', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'A draft worth keeping', exact: true }),
  ).toBeVisible();
});
test('homepage sample days work by keyboard and agree with the account itinerary', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('home-trip-estimate')).toHaveText(/165\.00/);
  await page.getByRole('button', { name: 'Day 2', exact: false }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Day 2', exact: false })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Art and neighborhoods' })).toBeVisible();
  await expect(page.locator('.example-day-heading')).toContainText(/60\.00/);
  await page.getByRole('button', { name: 'Day 3', exact: false }).click();
  await expect(page.getByRole('heading', { name: 'A slower final day' })).toBeVisible();
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  await account(page);
  await page.reload();
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
});
test('sign-out protects unsaved work and saved account trips reopen after sign-in', async ({
  page,
}) => {
  const user = await account(page);
  await page.goto('/example');
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill('Unsaved title');
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
  await nav(page).getByRole('link', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sign out with unsaved changes?' });
  await expect(dialog.getByRole('button', { name: 'Keep working' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Plan your next trip.' })).toBeVisible();
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  await nav(page).getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Open trip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Three days in Rome', exact: true }),
  ).toBeVisible();
});
test('legacy browser identities and trips never grant access or enter a new account', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate((plan) => {
    sessionStorage.setItem(
      'itinerary.demo.profile.v1',
      JSON.stringify({ user_id: 42, full_name: 'Maya Haddad', email: 'maya@example.test' }),
    );
    localStorage.setItem('itinerary.demo.saved.v1.42', JSON.stringify([plan]));
  }, createRomePlan());
  await page.reload();
  await expect(page.getByText(/Maya|maya@example/)).toHaveCount(0);
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  await account(page);
  await page.goto('/my-trips');
  await expect(page.getByRole('heading', { name: 'No saved trips yet' })).toBeVisible();
  expect(await savedTrips(page)).toEqual([]);
});
test('signed-in planning and server saves work when web storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    for (const method of ['getItem', 'setItem', 'removeItem'])
      Object.defineProperty(Storage.prototype, method, {
        value: () => {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
  });
  await example(page);
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  await page.goto('/my-trips');
  await expect(page.getByRole('button', { name: 'Open trip', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open trip', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
});
test('Home, account entry, and navigation fit mobile, tablet, and desktop widths', async ({
  page,
}) => {
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ['/', '/login', '/register']) {
      await page.goto(url);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
  }
  await account(page);
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/my-trips');
    await expect(page.getByRole('heading', { name: 'My trips', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test('visitor example edits survive sign-in and can then be saved privately', async ({ page }) => {
  const registered = await account(page);
  await page.request.post('/api/auth/logout', {
    headers: { 'X-CSRF-Token': registered.csrf_token },
    data: {},
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
  await expect(page.getByRole('link', { name: 'My trips', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill('My visitor itinerary');
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  expect((await page.request.post('/api/trips/save', { data: {} })).ok()).toBe(false);
  await page.getByRole('link', { name: 'Sign in to save trip', exact: true }).click();
  await page.getByLabel('Email address').fill(registered.email);
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'My visitor itinerary', exact: true }),
  ).toBeVisible();
  await expect(nav(page).getByRole('link', { name: 'My trips', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account', exact: true })).toBeDisabled();
  await nav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await expect(page.locator('.saved-trip')).toHaveCount(1);
  await expect(page.locator('.saved-trip')).toContainText('My visitor itinerary');
});

test('visitors can create an itinerary without browser history storage or an account', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption('1');
  await page.getByLabel('Start date', { exact: true }).fill('2027-02-02');
  await page.getByLabel('End date', { exact: true }).fill('2027-02-05');
  await expect(page.getByLabel('Destination city')).toHaveValue('1');
  await page.getByLabel('Total trip budget').fill('300');
  await page.getByRole('checkbox', { name: 'Food', exact: true }).check();
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details', exact: true }).click();
  await page.getByRole('button', { name: 'Create itinerary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Beirut trip', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in to save trip', exact: true })).toBeVisible();
  expect((await page.request.get('/api/session')).ok()).toBe(true);
  expect((await page.request.get('/api/trips')).status()).toBe(401);
  expect(
    await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length })),
  ).toEqual({ local: 0, session: 0 });
});
