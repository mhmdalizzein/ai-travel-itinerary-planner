import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { createRomePlan } from '../../frontend/src/demo/rome';
import type { Plan } from '../../frontend/src/planner/model';

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });
async function example(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Explore the Rome example', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByTestId('itinerary-total')).toHaveText(/165\.00/);
}
async function route(page: Page, path: string) {
  await page.evaluate((path) => {
    location.hash = path;
  }, path);
  await expect(page).toHaveURL(new RegExp(path.replaceAll('/', '\\/') + '$'));
}
async function rename(page: Page, title: string) {
  await page.getByRole('button', { name: 'Rename trip', exact: true }).click();
  await page.getByLabel('Trip name', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Update name', exact: true }).click();
}
async function save(page: Page) {
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved in this browser' })).toBeDisabled();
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
  const data = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('itinerary.guest.trips.v1')!),
  );
  expect(data[0].days[0].activities[0].place_id).toBeNull();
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
  await mainNav(page).getByRole('link', { name: 'Workspace', exact: true }).click();
  await leave.getByRole('button', { name: 'Discard and leave' }).click();
  await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible();
  await route(page, '/budget');
  await page.getByRole('button', { name: 'Edit budget' }).click();
  await page.getByLabel('Trip budget (EUR)').fill('100');
  await mainNav(page).getByRole('link', { name: 'Itinerary', exact: true }).click();
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Keep editing' }).click();
  await expect(leave).not.toBeVisible();
  await page.getByRole('button', { name: 'Update budget' }).click();
  await expect(page.getByTestId('budget-remaining')).toHaveText(/65\.00/);
  await expect(page.getByText('Over budget', { exact: true })).toBeVisible();
});

test('map tiles load only on request, markers select stops, and failure has a retry', async ({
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
  await example(page);
  await page.locator('.day-card').first().click();
  expect(requests).toBe(0);
  await page.getByRole('button', { name: 'Show map', exact: true }).click();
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
  await page.getByRole('button', { name: 'Show map', exact: true }).click();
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
  await second.goto('/#/start?goal=trips');
  await second.getByRole('button', { name: 'Open trip', exact: true }).click();
  await rename(page, 'Rome with a museum morning');
  await save(page);
  await rename(second, 'Rome with an afternoon walk');
  await second.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(second.getByRole('alert')).toContainText('updated in another tab');
  await second.getByRole('button', { name: 'Save as a new copy', exact: true }).click();
  await expect(second.getByRole('button', { name: 'Saved in this browser' })).toBeDisabled();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('itinerary.guest.trips.v1')!),
  );
  expect(saved).toHaveLength(2);
  expect(saved.map((p: Plan) => p.title).sort()).toEqual([
    'Rome with a museum morning',
    'Rome with an afternoon walk (copy)',
  ]);
  await second.close();
});

test('backups restore saved copies, reject invalid records and preserve conflicting versions', async ({
  page,
}) => {
  await example(page);
  await save(page);
  await mainNav(page).getByRole('link', { name: 'Browser storage', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const file = await download;
  const backup = await readFile((await file.path())!, 'utf8');
  expect(JSON.parse(backup).trips).toHaveLength(1);
  await page.getByRole('button', { name: 'Remove all saved copies' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Remove saved copies', exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText('Saved copies removed');
  await expect(mainNav(page).getByRole('link', { name: 'Itinerary', exact: true })).toBeVisible();
  const upload = (text: string) =>
    page.getByLabel('Trip backup file').setInputFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  await upload(backup);
  await expect(page.getByRole('status')).toContainText('1 trip imported');
  await upload(backup);
  await expect(page.getByRole('status')).toContainText('already saved');
  const broken = JSON.parse(backup);
  broken.trips.push({ id: 'invalid' });
  await upload(JSON.stringify(broken));
  await expect(page.getByRole('alert')).toContainText('Nothing was imported');
  const changed = JSON.parse(backup);
  changed.trips[0].title = 'Another Rome version';
  await upload(JSON.stringify(changed));
  await expect(page.getByRole('status')).toContainText('1 trip imported');
  await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await expect(page.locator('.saved-trip')).toHaveCount(2);
  await page.getByLabel('Search saved trips').fill('another');
  await expect(page.locator('.saved-trip')).toHaveCount(1);
  await page.getByLabel('Search saved trips').fill('none here');
  await expect(page.getByRole('heading', { name: 'No matching trips' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.getByLabel('Sort by', { exact: true }).selectOption('name');
  await expect(page.locator('.saved-trip').first()).toContainText('Another Rome version');
});

test('unreadable saved data stays untouched until an explicit repair', async ({ page }) => {
  await example(page);
  const valid = createRomePlan();
  const raw = JSON.stringify([valid, { broken: true }]);
  await page.evaluate((raw) => localStorage.setItem('itinerary.guest.trips.v1', raw), raw);
  await page.reload();
  await mainNav(page).getByRole('link', { name: 'Browser storage', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Saved data needs attention' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('itinerary.guest.trips.v1'))).toBe(raw);
  await page.getByRole('button', { name: 'Repair saved list' }).click();
  await page.getByRole('button', { name: 'Keep working' }).click();
  expect(await page.evaluate(() => localStorage.getItem('itinerary.guest.trips.v1'))).toBe(raw);
  await page.getByRole('button', { name: 'Repair saved list' }).click();
  await page.getByRole('button', { name: 'Keep readable trips and repair' }).click();
  await expect(page.getByRole('status')).toContainText('Readable trips kept');
  const repaired = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('itinerary.guest.trips.v1')!),
  );
  expect(repaired).toEqual([valid]);
});

test('saved copy removal keeps open work and opening another copy requires confirmation', async ({
  page,
}) => {
  await example(page);
  await save(page);
  await rename(page, 'Unsaved working title');
  await mainNav(page).getByRole('link', { name: 'My trips', exact: true }).click();
  await page.getByRole('button', { name: 'Open trip', exact: true }).click();
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await page.getByRole('button', { name: 'Remove saved copy' }).click();
  await page.getByRole('button', { name: 'Yes, remove trip' }).click();
  await mainNav(page).getByRole('link', { name: 'Itinerary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unsaved working title' })).toBeVisible();
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('updated in another tab');
  await page.getByRole('button', { name: 'Save as a new copy' }).click();
  await expect(page.getByRole('button', { name: 'Saved in this browser' })).toBeDisabled();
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
    await page.goto('/#/login');
    await check('sign-in');
    await page.getByRole('link', { name: 'Create an account', exact: true }).click();
    await check('registration');
    await page.getByRole('link', { name: 'Sign in', exact: true }).last().click();
    await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
    await check('workspace-empty');
    await page.getByRole('link', { name: 'Plan a trip', exact: true }).click();
    await check('trip-details');
    await page.getByRole('button', { name: 'Use the Rome example' }).click();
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
    await check('browser-storage');
    await route(page, '/help');
    await check('help');
    await route(page, '/not-found');
    await check('not-found');
  });
}

test('a thirty-day yen itinerary keeps its budget linked to the reviewed outline', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
  await page.getByLabel('Destination city').selectOption({ label: 'Tokyo, Japan' });
  await page.getByLabel('Start date', { exact: true }).fill('2028-02-10');
  await page.getByLabel('End date', { exact: true }).fill('2028-03-10');
  await page.getByLabel('Total trip budget').fill('30000');
  await page.getByLabel('Currency', { exact: true }).selectOption('JPY');
  await page.getByRole('checkbox', { name: 'Food', exact: true }).check();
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
  await mainNav(page).getByRole('link', { name: 'Workspace', exact: true }).click();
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
