import { openManualFields } from './helpers';
import { account, savedTrips, postTrip } from './helpers';
import { test, expect, type Page } from '@playwright/test';

async function enter(page: Page) {
  await account(page);
  await page.goto('/my-trips');
  await expect(page.getByRole('heading', { name: 'My trips', exact: true })).toBeVisible();
}
async function example(page: Page) {
  await account(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
}
async function editDay(page: Page) {
  await page.locator('.day-card').first().click();
  await page.getByRole('link', { name: 'Edit this day', exact: true }).click();
}
async function budget(page: Page) {
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Budget estimate', exact: true })
    .click();
}

test('complete storyboard: 165 → 162, category totals, save, reload, and reopen', async ({
  page,
}) => {
  const errors: string[] = [],
    apiCalls: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.url().includes('/api/')) apiCalls.push(request.url());
  });
  await page.goto('/');
  await page.screenshot({ path: 'test-results/frontend-previews/home.png', fullPage: true });
  await example(page);
  await page.screenshot({ path: 'test-results/frontend-previews/itinerary.png', fullPage: true });
  await page.locator('.day-card').first().click();
  await page.screenshot({ path: 'test-results/frontend-previews/day.png', fullPage: true });
  await expect(
    page.getByRole('button', { name: 'Show Museum visit on the schedule' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Show Museum visit on the schedule' }).click();
  await expect(page.locator('.schedule-list li.selected')).toContainText('Museum visit');
  await page.getByRole('link', { name: 'Edit this day' }).click();
  await page.getByRole('button', { name: 'Replace with coffee', exact: true }).click();
  await page.getByRole('button', { name: 'Add Largo Argentina exterior', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Evening walk', exact: true }).click();
  await page.getByRole('button', { name: 'Remove activity', exact: true }).click();
  await expect(page.getByTestId('edit-day-total')).toContainText(/EUR\s+52\.00/);
  await expect(page.locator('.edit-list > li')).toHaveCount(4);
  await page.screenshot({ path: 'test-results/frontend-previews/edit.png', fullPage: true });
  await budget(page);
  await expect(page.getByTestId('budget-total')).toHaveText(/EUR\s+162\.00/);
  await expect(page.getByTestId('budget-remaining')).toHaveText(/EUR\s+38\.00/);
  await expect(page.getByTestId('category-activity')).toHaveText(/EUR\s+62\.00/);
  await expect(page.getByTestId('category-food')).toHaveText(/EUR\s+85\.00/);
  await expect(page.getByTestId('category-local_travel')).toHaveText(/EUR\s+15\.00/);
  await page.screenshot({ path: 'test-results/frontend-previews/budget.png', fullPage: true });
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'My trips', exact: true })
    .click();
  await page.screenshot({ path: 'test-results/frontend-previews/saved.png', fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: 'Open trip', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+162\.00/);
  await page.locator('.day-card').first().click();
  await expect(
    page.locator('.schedule-list').getByRole('button', { name: /Coffee break/ }),
  ).toBeVisible();
  await expect(page.getByText('Evening walk', { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(apiCalls.some((url) => url.includes('/api/trips'))).toBe(true);
  const local = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(local).not.toContain('Sample preview only');
});

test('custom activity, unknown price, overlap rejection, and map fallback', async ({ page }) => {
  await example(page);
  await editDay(page);
  await page.getByRole('button', { name: 'Add an activity', exact: true }).click();
  await page.getByLabel('Activity name', { exact: true }).fill('Quiet break');
  await page.getByLabel('Start time', { exact: true }).fill('09:30');
  await page.getByLabel('End time', { exact: true }).fill('10:00');
  await page.getByLabel('Activity estimate', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('overlaps');
  await expect(page.locator('.edit-list > li')).toHaveCount(4);
  await page.getByLabel('Start time', { exact: true }).fill('16:00');
  await page.getByLabel('End time', { exact: true }).fill('16:30');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.locator('.edit-list > li')).toHaveCount(5);
  await expect(page.locator('.edit-list > li').filter({ hasText: 'Quiet break' })).toContainText(
    'unknown',
  );
  await budget(page);
  await expect(page.getByText('Known subtotal', { exact: true })).toBeVisible();
  await expect(page.getByText('Provisional amount left', { exact: true })).toBeVisible();
  await expect(page.getByTestId('budget-total')).toHaveText(/EUR\s+165\.00/);
  await page.goto('/itinerary/day/1?map=unavailable');
  await expect(
    page.getByRole('heading', { name: 'The map isn’t available just now.' }),
  ).toBeVisible();
  await expect(
    page.locator('.schedule-list').getByRole('button', { name: /Quiet break/ }),
  ).toBeVisible();
});

test('reordering adjusts times and removing the last stop is rejected', async ({ page }) => {
  await example(page);
  await editDay(page);
  await page.getByRole('button', { name: 'Move Lunch earlier', exact: true }).click();
  await expect(page.locator('.edit-list > li').first()).toContainText('Lunch');
  await expect(page.getByRole('status').filter({ hasText: 'Stops reordered.' })).toBeVisible();
  for (const name of ['Museum visit', 'Gelato break', 'Evening walk']) {
    await page.getByRole('button', { name: `Remove ${name}`, exact: true }).click();
    await page.getByRole('button', { name: 'Remove activity', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Remove Lunch', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Keep at least one activity in each day.');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
});

test('generation retry preserves the reviewed trip and stays a labeled example', async ({
  page,
}) => {
  await enter(page);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Plan a trip', exact: true })
    .click();
  await openManualFields(page);
  await page.getByRole('button', { name: 'Use the Rome example' }).click();
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await page.goto('/generating?example=error');
  await expect(page.getByRole('alert')).toContainText('Your trip details are still here.');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
  await expect(page.locator('.demo-banner')).toHaveCount(0);
  await expect(page.locator('.planner-heading')).toContainText('Example itinerary');
});

test('a different destination is never presented as a generated Rome itinerary', async ({
  page,
}) => {
  await enter(page);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Plan a trip', exact: true })
    .click();
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption({ label: 'Paris, France' });
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByLabel('Total trip budget').fill('400');
  await page.getByRole('checkbox', { name: 'History', exact: true }).check();
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await expect(page.getByRole('heading', { name: 'Review trip details' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Rome example', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Three days in Rome' })).toBeVisible();
  await expect(page.getByText('of EUR', { exact: false })).toContainText('200.00');
});

test('validation links work with browser routing and focus their fields', async ({ page }) => {
  await enter(page);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Plan a trip', exact: true })
    .click();
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await page.getByRole('link', { name: 'Choose a city from the list.', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toBeFocused();
  await expect(page).toHaveURL(/\/trips\/new$/);
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
});

test('server save failures preserve the working trip and account deletion is confirmed', async ({
  page,
}) => {
  await example(page);
  await page.route('**/api/trips/save', (r) =>
    r.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { message: 'We could not save the trip. Try again.' } }),
    }),
  );
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('could not save');
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
  await page.unroute('**/api/trips/save');
  await page.reload();
  await expect(page.getByTestId('itinerary-total')).toBeVisible();
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'My trips', exact: true })
    .click();
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click();
  await page.getByRole('button', { name: 'Keep trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open trip', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete trip', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No saved trips yet' })).toBeVisible();
  expect(await savedTrips(page)).toEqual([]);
});

test('an unreadable server response cannot crash history and retry recovers the list', async ({
  page,
}) => {
  await account(page);
  await page.route('**/api/trips', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        trips: [{ id: 'bad', details: { destination: {} }, days: [{ activities: [null] }] }],
      }),
    }),
  );
  await page.goto('/my-trips');
  await expect(page.getByRole('heading', { name: 'My trips', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('could not be read');
  await page.unroute('**/api/trips');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No saved trips yet' })).toBeVisible();
  expect(await savedTrips(page)).toEqual([]);
});

test('mobile pages and editing fit narrow viewports', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await example(page);
  await page.screenshot({
    path: 'test-results/frontend-previews/itinerary-mobile.png',
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await editDay(page);
  await page.screenshot({ path: 'test-results/frontend-previews/edit-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Replace with coffee' }).click();
  await budget(page);
  await expect(page.getByTestId('budget-total')).toHaveText(/EUR\s+162\.00/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('changing the day closes the previous activity editor', async ({ page }) => {
  await example(page);
  await page.goto('/itinerary/day/2/edit');
  await page.getByRole('button', { name: 'Edit Gallery visit', exact: true }).click();
  await expect(page.getByLabel('Activity name')).toHaveValue('Gallery visit');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: /^Day 1/ }).click();
  await expect(page.getByRole('heading', { name: 'Ancient Rome', exact: true })).toBeVisible();
  await expect(page.getByLabel('Activity name')).toHaveCount(0);
  await expect(page.locator('.edit-list > li')).toHaveCount(4);
});
