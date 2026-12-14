import { test, expect } from './fixtures';
import { account, savedTrips, postTrip } from './helpers';
import { type Page } from '@playwright/test';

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
