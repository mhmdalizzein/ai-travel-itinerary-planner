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
      .getByRole('link', { name: 'Budget estimate', exact: true })
      .click();
  } else if (path === '/itinerary/day/1/edit') {
    await page.locator('.day-card').first().click();
    await page.getByRole('link', { name: 'Edit this day', exact: true }).click();
  } else if (path === '/my-trips' || path === '/workspace') {
    await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  } else if (path === '/account') {
    await mainNav(page).getByRole('link', { name: 'Account', exact: true }).click();
  } else if (path === '/help') {
    await mainNav(page).getByRole('link', { name: 'Help', exact: true }).click();
  } else await page.goto(path);
}
async function rename(page: Page, title: string) {
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
}
async function save(page: Page) {
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
}
async function editor(page: Page) {
  await route(page, '/itinerary/day/1/edit');
  await page.getByRole('button', { name: 'Edit Museum visit', exact: true }).click();
}

test('activity forms preserve both cost rows and reset changed place references', async ({
  page,
}) => {
  await example(page);
  await editor(page);
  await page.getByLabel('Estimate includes').selectOption('both');
  await page.getByLabel('Food estimate', { exact: true }).fill('2.50');
  await page.getByLabel('Place or area').fill('Capitoline entrance');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Museum visit', exact: true }).click();
  await expect(page.getByLabel('Estimate includes')).toHaveValue('both');
  await expect(page.getByLabel('Activity estimate', { exact: true })).toHaveValue('18.00');
  await expect(page.getByLabel('Food estimate', { exact: true })).toHaveValue('2.50');
  await page.keyboard.press('Escape');
  await save(page);
  const data = await savedTrips(page);
  expect(data[0].days[0].activities[0].place?.name).toBe('Capitoline entrance');
  expect(data[0].days[0].activities[0].place_id).toBeGreaterThan(0);
  expect(data[0].days[0].activities[0].costs).toHaveLength(3);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('edit-day-total')).toContainText(/55\.00/);
});

test('Back and Escape protect unapplied form changes and restore focus', async ({ page }) => {
  await example(page);
  await page.locator('.day-card').first().click();
  await page.getByRole('link', { name: 'Edit this day' }).click();
  await page.getByRole('button', { name: 'Edit Museum visit', exact: true }).click();
  await page.getByLabel('Activity name', { exact: true }).fill('Changed museum');
  await page.goBack();
  const leave = page.getByRole('dialog', { name: 'Leave without applying changes?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Keep editing' }).click();
  await expect(leave).not.toBeVisible();
  await expect(page.getByLabel('Activity name', { exact: true })).toHaveValue('Changed museum');
  await page.keyboard.press('Escape');
  const cancel = page.getByRole('dialog', { name: 'Discard these edits?' });
  await expect(cancel).toBeVisible();
  await cancel.getByRole('button', { name: 'Discard edits' }).click();
  await expect(page.getByRole('button', { name: 'Edit Museum visit', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Rename day' }).click();
  await page.getByLabel('Day name', { exact: true }).fill('A different day');
  await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await leave.getByRole('button', { name: 'Discard and leave' }).click();
  await expect(page.getByRole('heading', { name: 'My trips', exact: true })).toBeVisible();
  await route(page, '/budget');
  await page.getByRole('button', { name: 'Edit budget' }).click();
  await page.getByLabel('Trip budget (EUR)').fill('100');
  await mainNav(page).getByRole('link', { name: 'Current trip', exact: true }).click();
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Keep editing' }).click();
  await expect(leave).not.toBeVisible();
  await page.getByRole('button', { name: 'Update budget' }).click();
  await expect(page.getByTestId('budget-remaining')).toHaveText(/65\.00/);
  await expect(page.getByText('Over budget', { exact: true })).toBeVisible();
});

test('the daily map loads with numbered stops, hides on request, and retries failed tiles', async ({
  page,
}) => {
  let requests = 0,
    fail = false;
  await page.route('https://tile.openstreetmap.org/**', async (request) => {
    requests++;
    if (fail) return request.abort();
    await request.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
        'base64',
      ),
    });
  });
  expect(requests).toBe(0);
  await example(page);
  await page.locator('.day-card').first().click();
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
  expect(requests).toBeGreaterThan(0);
  await expect(page.locator('.trip-marker')).toHaveCount(4);
  await expect(page.locator('.trip-marker').first()).toHaveCSS('display', 'grid');
  await page.locator('.trip-marker').nth(1).click();
  await expect(page.locator('.schedule-list li.selected')).toContainText('Lunch');
  await expect(page.locator('.leaflet-control-attribution')).toContainText(
    'OpenStreetMap contributors',
  );
  await page.getByRole('button', { name: 'Hide map', exact: true }).click();
  fail = true;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'The map couldn’t load.' })).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Retry map', exact: true }).click();
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The map couldn’t load.' })).toHaveCount(0);
});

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

for (const width of [375, 1440]) {
  test(`key pages and editor pass accessibility checks at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    async function check(name: string) {
      await expect(page.locator('h1')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name,
      ).toBe(true);
      await page.screenshot({
        path: `test-results/completion/${name}-${width}.png`,
        fullPage: true,
      });
      const scan = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect(
        scan.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
        name,
      ).toEqual([]);
    }
    await page.goto('/');
    await check('home');
    await page.goto('/login');
    await check('sign-in');
    await page.getByRole('link', { name: 'Create an account', exact: true }).click();
    await check('registration');
    await account(page);
    await page.goto('/my-trips');
    await check('history-empty');
    await mainNav(page).getByRole('link', { name: 'Plan a trip', exact: true }).click();
    await openManualFields(page);
    await check('trip-details');
    await openManualFields(page);
    await page.getByRole('button', { name: 'Use the Rome example' }).click();
    await openManualFields(page);
    if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
      await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
    await page.getByRole('button', { name: 'Review trip details' }).click();
    await check('trip-review');
    await page.getByRole('button', { name: 'Open Rome example', exact: true }).click();
    await check('overview');
    await page.locator('.day-card').first().click();
    await check('daily-plan');
    await page.getByRole('link', { name: 'Edit this day' }).click();
    await check('edit-day');
    await page.getByRole('button', { name: 'Edit Museum visit', exact: true }).click();
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(scan.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual(
      [],
    );
    await page.screenshot({
      path: `test-results/completion/activity-editor-${width}.png`,
      fullPage: true,
    });
    await page.keyboard.press('Escape');
    await route(page, '/budget');
    await check('budget');
    await save(page);
    await route(page, '/my-trips');
    await check('my-trips');
    await route(page, '/workspace');
    await check('workspace');
    await route(page, '/account');
    await check('account');
    await route(page, '/help');
    await check('help');
    await route(page, '/not-found');
    await check('not-found');
  });
}

test('a thirty-day yen itinerary keeps its budget linked to the reviewed outline', async ({
  page,
}) => {
  await account(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await openManualFields(page);
  await page.getByLabel('Destination city').selectOption({ label: 'Tokyo, Japan' });
  await page.getByLabel('Start date', { exact: true }).fill('2028-02-10');
  await page.getByLabel('End date', { exact: true }).fill('2028-03-10');
  await page.getByLabel('Total trip budget').fill('30000');
  await page.getByLabel('Currency', { exact: true }).selectOption('JPY');
  await page.getByRole('checkbox', { name: 'Food', exact: true }).check();
  await openManualFields(page);
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details' }).click();
  await page.getByRole('button', { name: 'Create itinerary', exact: true }).click();
  await expect(page.locator('.day-card')).toHaveCount(30);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await route(page, '/budget');
  await page.getByRole('button', { name: 'Edit budget' }).click();
  await page.getByLabel('Trip budget (JPY)').fill('32000.50');
  await page.getByRole('button', { name: 'Update budget' }).click();
  await expect(page.getByRole('alert')).toContainText('whole');
  await page.getByLabel('Trip budget (JPY)').fill('32000');
  await page.getByRole('button', { name: 'Update budget' }).click();
  await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('link', { name: 'Review trip details', exact: true }).click();
  await expect(page.getByTestId('review-budget')).toHaveText(/JPY\s+32,000/);
  await page.reload();
  await expect(page.getByTestId('review-budget')).toHaveText(/JPY\s+32,000/);
});

test('coordinate errors reveal their field and downloaded text reflects the latest work', async ({
  page,
}) => {
  await example(page);
  await editor(page);
  await page.getByText('Add a map pin', { exact: false }).click();
  await page.getByLabel('Latitude', { exact: true }).fill('91');
  await page.getByText('Add a map pin', { exact: false }).click();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await page.getByRole('link', { name: /Add a place name and both coordinates/ }).click();
  await expect(page.getByLabel('Latitude', { exact: true })).toBeFocused();
  await page.getByLabel('Latitude', { exact: true }).fill('41.89');
  await page.getByLabel('Activity name', { exact: true }).fill('Morning museum visit');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await route(page, '/itinerary');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download itinerary' }).click();
  const file = await downloading;
  const text = await readFile((await file.path())!, 'utf8');
  expect(text).toContain('Morning museum visit');
  expect(text).toContain('2027-04-12');
  expect(text).toMatch(/EUR\s+165\.00/);
  expect(text).toContain('09:00–10:30');
});
