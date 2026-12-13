import { openManualFields } from './helpers';
import { account, savedTrips, postTrip } from './helpers';
import { test, expect } from '@playwright/test';
test('a custom itinerary can be created, saved unfinished and resumed after refresh', async ({
  page,
}) => {
  await account(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption({ label: 'Paris, France' });
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByLabel('Total trip budget').fill('300');
  await page.getByRole('checkbox', { name: 'History', exact: true }).check();
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await page.getByRole('button', { name: 'Create itinerary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Paris trip', exact: true })).toBeVisible();
  await expect(page.locator('.day-card')).toHaveCount(3);
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Paris trip', exact: true })).toBeVisible();
  await page.locator('.day-card').first().click();
  await page.getByRole('link', { name: 'Add the first activity' }).click();
  await page.getByRole('button', { name: 'Add an activity', exact: true }).click();
  await page.getByLabel('Activity name', { exact: true }).fill('Museum morning');
  await page.getByLabel('Start time', { exact: true }).fill('10:00');
  await page.getByLabel('End time', { exact: true }).fill('11:00');
  await page.getByLabel('Activity estimate', { exact: true }).fill('10');
  await page.getByLabel('Incoming travel estimate').fill('0');
  await page.getByLabel('Travel time before this stop').fill('0');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Budget estimate', exact: true })
    .click();
  await expect(page.getByTestId('budget-total')).toHaveText(/EUR\s+10\.00/);
  await expect(page.getByTestId('budget-remaining')).toHaveText(/EUR\s+290\.00/);
});
test('the Rome edit still updates every cost view after confirmation', async ({ page }) => {
  await account(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/EUR\s+165\.00/);
  await page.locator('.day-card').first().click();
  await page.getByRole('link', { name: 'Edit this day', exact: true }).click();
  await page.getByRole('button', { name: 'Replace with coffee', exact: true }).click();
  await page.getByRole('button', { name: 'Add Largo Argentina exterior', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Evening walk', exact: true }).click();
  await page.getByRole('button', { name: 'Remove activity', exact: true }).click();
  await expect(page.getByTestId('edit-day-total')).toContainText(/EUR\s+52\.00/);
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Budget estimate', exact: true })
    .click();
  await expect(page.getByTestId('budget-total')).toHaveText(/EUR\s+162\.00/);
  await expect(page.getByTestId('budget-remaining')).toHaveText(/EUR\s+38\.00/);
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
});
