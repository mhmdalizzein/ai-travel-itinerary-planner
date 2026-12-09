import { account, testPassword } from './helpers';
import { test, expect, type Page } from '@playwright/test';
import { tripSearchFromState } from '../../frontend/src/trip-search';

async function search(page: Page, destination = '5') {
  await page.getByLabel('Search destination').selectOption(destination);
  await page.getByLabel('Search start date').fill('2027-04-12');
  await page.getByLabel('Search end date').fill('2027-04-14');
  await page.getByRole('button', { name: 'Plan my trip', exact: true }).click();
}

test('homepage search survives account choices and reaches the signed-in trip form', async ({
  page,
}) => {
  const registered = await account(page);
  await page.request.post('/api/auth/logout', {
    headers: { 'X-CSRF-Token': registered.csrf_token },
    data: {},
  });
  await page.goto('/');
  await search(page);
  await expect(page.getByLabel('Destination city')).toHaveValue('5');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Sign in', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create an account', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByLabel('Email address').fill(registered.email);
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('5');
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2027-04-12');
  await expect(page.getByLabel('End date', { exact: true })).toHaveValue('2027-04-14');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('');
  await page.reload();
  await expect(page.getByLabel('Destination city')).toHaveValue('5');
});

test('a new search asks before changing existing details and preserves budget and interests', async ({
  page,
}) => {
  await account(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await page.getByLabel('Destination city').selectOption('2');
  await page.getByLabel('Total trip budget').fill('450');
  await page.getByRole('checkbox', { name: 'History', exact: true }).check();
  await page.getByRole('link', { name: 'Itinerary home', exact: true }).click();
  await search(page);
  await page.getByRole('button', { name: 'Keep current details', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('2');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('450');
  await page.getByRole('link', { name: 'Itinerary home', exact: true }).click();
  await search(page, '7');
  await page.getByRole('button', { name: 'Use search details', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('7');
  await expect(page.getByLabel('Total trip budget')).toHaveValue('450');
  await expect(page.getByRole('checkbox', { name: 'History', exact: true })).toBeChecked();
});

test('homepage search validates dates and destination filters select a real catalog city', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Plan my trip', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a destination city.');
  await expect(page.getByRole('alert')).toBeFocused();
  await page.getByRole('button', { name: 'Europe', exact: true }).click();
  await expect(page.locator('.city-choice')).toHaveCount(4);
  await page.locator('.city-choice').filter({ hasText: 'Rome' }).click();
  await expect(page.getByLabel('Search destination')).toHaveValue('6');
  await expect(page.getByLabel('Search destination')).toBeFocused();
  await page.getByLabel('Search start date').fill('2027-04-12');
  await page.getByLabel('Search end date').fill('2027-05-12');
  await page.getByRole('button', { name: 'Plan my trip', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a trip of 30 days or fewer.');
});

test('search state accepts only catalog destinations and valid date ranges', () => {
  const valid = { destination_id: '5', start_date: '2027-04-12', end_date: '2027-04-14' };
  expect(tripSearchFromState({ tripSearch: valid })).toEqual(valid);
  for (const value of [
    null,
    {},
    { tripSearch: 'Paris' },
    { tripSearch: { ...valid, destination_id: '999' } },
    { tripSearch: { ...valid, start_date: '2027-02-30' } },
    { tripSearch: { ...valid, end_date: '2027-04-11' } },
    { tripSearch: { ...valid, end_date: '2027-05-12' } },
  ]) {
    expect(tripSearchFromState(value)).toBeNull();
  }
});
