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

async function budget(page: Page) {
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Costs', exact: true })
    .click();
}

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
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Costs', exact: true })
    .click();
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
