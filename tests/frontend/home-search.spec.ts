import { test, expect } from './fixtures';
import { account, testPassword } from './helpers';
import { type Page } from '@playwright/test';
import { tripSearchFromState } from '../../frontend/src/trip-search';

async function search(page: Page, destination = '5') {
  const labels: Record<string, string> = {
    '1': 'Beirut, Lebanon',
    '2': 'Istanbul, Türkiye',
    '3': 'London, United Kingdom',
    '4': 'New York, United States',
    '5': 'Paris, France',
    '6': 'Rome, Italy',
    '7': 'Tokyo, Japan',
  };
  await page.getByLabel('Destination city').fill(labels[destination] ?? destination);
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
}

test('planning details survive account choices and reaches the signed-in trip form', async ({
  page,
}) => {
  const registered = await account(page);
  await page.request.post('/api/auth/logout', {
    headers: { 'X-CSRF-Token': registered.csrf_token },
    data: {},
  });
  await page.goto('/plan');
  await search(page);
  await expect(page.getByLabel('Destination city')).toHaveValue('Paris, France');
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
  if (await page.getByLabel('Confirm password').count())
    await page.getByLabel('Confirm password').fill(testPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('Paris, France');
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2027-04-12');
  await expect(page.getByLabel('End date', { exact: true })).toHaveValue('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByLabel('Total trip budget')).toHaveValue('');
  await page.reload();
  await expect(page.getByLabel('Destination city')).toHaveValue('Paris, France');
});

test('the single planning form keeps budget and interests when the destination changes', async ({
  page,
}) => {
  await account(page);
  await page.goto('/plan');
  await search(page, '2');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await page.getByLabel('Total trip budget').fill('450');
  await page.getByLabel('Your interests', { exact: true }).fill('History');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await search(page, '7');
  await expect(page.getByLabel('Destination city')).toHaveValue('Tokyo, Japan');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByLabel('Total trip budget')).toHaveValue('450');
  await expect(page.getByLabel('Your interests', { exact: true })).toHaveValue('History');
});

test('the unified form validates dates and destination links choose a supported city', async ({
  page,
}) => {
  await page.goto('/plan?destination=6');
  await expect(page.getByLabel('Destination city')).toHaveValue('Rome, Italy');
  await expect(page).toHaveURL(/\/plan$/);
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByRole('alert')).toContainText('Check the travel dates');
  await expect(page.getByRole('alert')).toBeFocused();
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-05-12');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.locator('#end_date-error')).toContainText('30 days or fewer');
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
