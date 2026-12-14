import { chatChange } from './helpers';
import { openManualFields } from './helpers';
import { account, savedTrips, postTrip } from './helpers';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { createRomePlan } from '../../frontend/src/demo/rome';
import type { Plan } from '../../frontend/src/planner/model';

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });
async function example(page: Page) {
  await account(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
}
async function route(page: Page, path: string) {
  if (path === '/budget') {
    if (!(await page.getByRole('navigation', { name: 'Itinerary sections' }).count()))
      await mainNav(page).getByRole('link', { name: 'Current trip', exact: true }).click();
    await page
      .getByRole('navigation', { name: 'Itinerary sections' })
      .getByRole('link', { name: 'Costs', exact: true })
      .click();
  } else if (path === '/my-trips' || path === '/workspace') {
    await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  } else if (path === '/account') {
    await mainNav(page).getByRole('link', { name: 'Account', exact: true }).click();
  } else if (path === '/help') {
    await mainNav(page).getByRole('link', { name: 'Help', exact: true }).click();
  } else await page.goto(path);
}
async function rename(page: Page, title: string) {
  await chatChange(page, 'Rename trip to ' + title);
}
async function save(page: Page) {
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
}

test('a stale tab cannot overwrite newer work and can save a separate copy', async ({
  page,
  context,
}) => {
  await example(page);
  await save(page);
  const second = await context.newPage();
  await second.goto('/start?goal=trips');
  await second.getByRole('button', { name: 'Open trip', exact: true }).click();
  await rename(page, 'Rome with a museum morning');
  await save(page);
  await rename(second, 'Rome with an afternoon walk');
  await second.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(second.getByRole('alert')).toContainText('updated in another session');
  await second.getByRole('button', { name: 'Save as a new copy', exact: true }).click();
  await expect(second.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  const saved = await savedTrips(page);
  expect(saved).toHaveLength(2);
  expect(saved.map((p: Plan) => p.title).sort()).toEqual([
    'Rome with a museum morning',
    'Rome with an afternoon walk (copy)',
  ]);
  await second.close();
});

test('account copies and text exports preserve versions while invalid records are rejected', async ({
  page,
}) => {
  await example(page);
  await save(page);
  const initial = (await savedTrips(page))[0];
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download itinerary', exact: true }).click();
  const file = await download;
  const text = await readFile((await file.path())!, 'utf8');
  expect(text).toContain('Three days in Rome');
  expect(text).toContain('Museum visit');
  const copy = {
    ...initial,
    id: `trip-${crypto.randomUUID()}`,
    title: 'Another Rome version',
    version: undefined,
    saved_at: undefined,
  };
  expect((await postTrip(page.request, copy)).status()).toBe(200);
  const broken = structuredClone(copy);
  broken.id = `trip-${crypto.randomUUID()}`;
  broken.days[0].activities[0].costs.push({ ...broken.days[0].activities[0].costs[0] });
  expect((await postTrip(page.request, broken)).status()).toBe(422);
  const plans = await savedTrips(page);
  expect(plans).toHaveLength(2);
  expect(plans.map((p) => p.title).sort()).toEqual(['Another Rome version', 'Three days in Rome']);
  await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await expect(page.locator('.saved-trip')).toHaveCount(2);
  await page.getByLabel('Search trips').fill('another');
  await expect(page.locator('.saved-trip')).toHaveCount(1);
  await page.getByLabel('Search trips').fill('none here');
  await expect(page.getByRole('heading', { name: 'No matching trips' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await page.getByLabel('Sort by', { exact: true }).selectOption('name');
  await expect(page.locator('.saved-trip').first()).toContainText('Another Rome version');
});

test('unreadable history responses leave account data untouched and recover safely', async ({
  page,
}) => {
  await example(page);
  await save(page);
  const before = await savedTrips(page);
  await page.route('**/api/trips', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ trips: [{ id: 'broken' }] }),
    }),
  );
  await page.goto('/my-trips');
  await expect(page.getByRole('alert')).toContainText('could not be read');
  expect(await savedTrips(page)).toEqual(before);
  await page.unroute('**/api/trips');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open trip', exact: true })).toBeVisible();
  expect(await savedTrips(page)).toEqual(before);
});

test('deleting an account trip keeps open work and opening a saved version requires confirmation', async ({
  page,
}) => {
  await example(page);
  await save(page);
  await rename(page, 'Unsaved working title');
  await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('button', { name: 'Open trip', exact: true }).click();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await page.getByRole('button', { name: 'Delete trip', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete trip', exact: true }).click();
  await mainNav(page).getByRole('link', { name: 'Current trip', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unsaved working title' })).toBeVisible();
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  expect((await savedTrips(page))[0].title).toBe('Unsaved working title');
});
