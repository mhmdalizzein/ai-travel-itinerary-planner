import { test, expect, type Page } from '@playwright/test';
import { createRomePlan } from '../../frontend/src/demo/rome';

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

async function openExample(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
}

test('Start planning offers an explicit guest choice without collecting an identity', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page).toHaveURL(/#\/trips\/new$/);
  await expect(page.getByLabel('Destination city')).toBeVisible();
  await expect(page.getByLabel('Destination city')).toHaveValue('');
  await expect(page.getByText('Guest mode', { exact: true })).toBeVisible();
  await expect(page.locator('input[type="email"], input[type="password"]')).toHaveCount(0);
  await expect(page.locator('.demo-banner')).toHaveCount(0);
  const data = await page.evaluate(() => ({ ...sessionStorage, ...localStorage }));
  expect(Object.keys(data).sort()).toEqual([
    'itinerary.guest.details.v1',
    'itinerary.guest.session.v1',
  ]);
  expect(data['itinerary.guest.session.v1']).toBe('active');
  expect(JSON.parse(data['itinerary.guest.details.v1']).reviewed).toBeNull();
});

test('sign-in is honest about availability and does not discard an existing guest draft', async ({
  page,
}) => {
  await page.goto('/#/register');
  await expect(
    page.getByText('Online sign-in and account creation are not available on this site yet.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Plan a trip', exact: true }).click();
  await page.getByLabel('Destination city').selectOption({ label: 'Paris, France' });
  await page.getByLabel('Total trip budget').fill('450');
  await page.goto('/#/login');
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await page.getByRole('link', { name: 'Continue details', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('5');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('450');
});

test('homepage sample days work by keyboard and its estimate matches the open itinerary', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('home-trip-estimate')).toHaveText(/EUR\s+165\.00/);
  await page.getByRole('button', { name: 'Day 2', exact: false }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Day 2', exact: false })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Art and neighborhoods' })).toBeVisible();
  await expect(page.locator('.example-day-heading')).toContainText(/EUR\s+60\.00/);
  await page.getByRole('button', { name: 'Day 3', exact: false }).click();
  await expect(page.getByRole('heading', { name: 'A slower final day' })).toBeVisible();
  await expect(page.locator('.example-day-heading')).toContainText(/EUR\s+50\.00/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await navigation(page).getByRole('link', { name: 'How it works' }).click();
  await expect(page.locator('#how-it-works')).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
});

test('leaving guest mode warns about unsaved work and saved trips reopen on return', async ({
  page,
}) => {
  await openExample(page);
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await navigation(page).getByRole('link', { name: 'Browser storage', exact: true }).click();
  await page.getByRole('button', { name: 'Leave guest mode', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Leave guest mode?' });
  await expect(confirmation.getByRole('button', { name: 'Keep working' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Leave guest mode', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Leave guest mode', exact: true }).click();
  await confirmation.getByRole('button', { name: 'Leave guest mode', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Plan your next trip.' })).toBeVisible();
  await expect(page.getByText('Guest mode', { exact: true })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('itinerary.guest.session.v1')))
    .toBeNull();
  await page.reload();
  await navigation(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await page.getByRole('button', { name: 'Open trip', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
});

test('legacy sample identities are not restored and valid saved trips migrate once', async ({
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
  await expect(page.getByText('Guest mode', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Maya|maya@example/)).toHaveCount(0);
  await navigation(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open trip' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('itinerary.demo.profile.v1'))).toBeNull();
  await page.getByRole('button', { name: 'Remove saved copy' }).click();
  await page.getByRole('button', { name: 'Yes, remove trip', exact: true }).click();
  await navigation(page).getByRole('link', { name: 'Workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Leave guest mode' }).click();
  await expect(page.getByRole('heading', { name: 'Plan your next trip.' })).toBeVisible();
  await expect(page.getByText('Guest mode', { exact: true })).toHaveCount(0);
  await page.reload();
  await navigation(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open trip' })).toHaveCount(0);
});

test('guest exploration remains usable when browser storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      Object.defineProperty(Storage.prototype, method, {
        value: () => {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
    }
  });
  await openExample(page);
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Browser storage is unavailable');
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
  await page.goto('/#/login');
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Continue itinerary' })).toBeVisible();
});

test('homepage, guest entry, and header fit mobile, tablet, and desktop widths', async ({
  page,
}) => {
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.evaluate(() => sessionStorage.removeItem('itinerary.guest.session.v1'));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Plan your next trip.' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (width === 375 || width === 1440)
      await page.screenshot({
        path: `test-results/frontend-previews/home-${width}.png`,
        fullPage: true,
      });
    await navigation(page).getByRole('link', { name: 'Sign in', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (width === 375)
      await page.screenshot({
        path: 'test-results/frontend-previews/guest-access-mobile.png',
        fullPage: true,
      });
    await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (width === 375)
      await page.screenshot({
        path: 'test-results/frontend-previews/guest-workspace-mobile.png',
        fullPage: true,
      });
  }
});
