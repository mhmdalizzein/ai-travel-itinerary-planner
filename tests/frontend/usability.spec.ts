import { account } from './helpers';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createRomePlan } from '../../frontend/src/demo/rome';
import { googlePlaceUrl, googleWalkingRoutes } from '../../frontend/src/planner/google-maps';

test('Home discovers destinations and every planning entry uses one form without discarding inputs', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByLabel('Destination city')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Start planning', exact: true })).toHaveAttribute(
    'href',
    '/plan',
  );
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await page.getByLabel('Destination city').selectOption('5');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await page.getByLabel('Total trip budget').fill('400');
  await page.getByRole('checkbox', { name: 'History', exact: true }).check();
  await page.getByRole('link', { name: 'Itinerary home', exact: true }).click();
  await page.locator('.city-choice').filter({ hasText: 'Rome' }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.locator('.answers-table')).toContainText('Rome, Italy');
  await expect(page.locator('.answers-table')).toContainText('400.00');
  await expect(page.locator('.answers-table')).toContainText('12 Apr 2027');
  await expect(page.locator('.answers-table')).toContainText('History');
  await page.getByRole('link', { name: 'Plan a trip', exact: true }).click();
  await expect(page.locator('.answers-table')).toContainText('400.00');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Build itinerary', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review trip details', exact: true })).toBeHidden();
});

test('old Home planner bookmarks resolve to the canonical planning page', async ({ page }) => {
  await page.goto('/#trip-search');
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByLabel('Destination city')).toBeVisible();
});

test('Google Maps routes retain every pinned leg and split long days for mobile waypoint limits', () => {
  const original = createRomePlan().days[0].activities[0];
  const stops = Array.from({ length: 10 }, (_, i) => ({
    ...structuredClone(original),
    activity_id: String(i),
    place: { name: `Stop ${i}`, latitude: 41 + i / 100, longitude: 12 },
  }));
  stops.splice(2, 0, { ...structuredClone(original), place: null });
  const before = JSON.stringify(stops);
  const routes = googleWalkingRoutes(stops);
  expect(routes).toHaveLength(3);
  const legs: string[] = [];
  for (const route of routes) {
    const url = new URL(route.href);
    expect(url.origin).toBe('https://www.google.com');
    expect(url.searchParams.get('api')).toBe('1');
    expect(url.searchParams.get('travelmode')).toBe('walking');
    const waypoints = url.searchParams.get('waypoints')?.split('|') ?? [];
    expect(waypoints.length).toBeLessThanOrEqual(3);
    const points = [
      url.searchParams.get('origin')!,
      ...waypoints,
      url.searchParams.get('destination')!,
    ];
    for (let i = 1; i < points.length; i++) legs.push(`${points[i - 1]} -> ${points[i]}`);
    expect(route.href.length).toBeLessThan(2048);
  }
  const expected = stops
    .filter((s) => s.place)
    .map((s) => `${s.place!.latitude},${s.place!.longitude}`);
  expect(legs).toEqual(expected.slice(1).map((p, i) => `${expected[i]} -> ${p}`));
  expect(JSON.stringify(stops)).toBe(before);
  expect(googleWalkingRoutes(stops.slice(0, 1))).toEqual([]);
  expect(googlePlaceUrl(null, 'Rome')).toBeNull();
  const search = new URL(
    googlePlaceUrl({ name: 'Cafe & bakery / ? #', latitude: null, longitude: null }, 'Rome')!,
  );
  expect(search.searchParams.get('query')).toBe('Cafe & bakery / ? #, Rome');
});

test('mobile result has a clear next action and switches between schedule and usable map directions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  await page.goto('/example');
  await expect(page.locator('.destination-label')).toHaveText('Rome, Italy');
  await page.getByRole('link', { name: 'View day 1 →', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Day schedule' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Schedule', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Map & directions', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Day schedule' })).toBeHidden();
  const route = page.locator('.google-route-actions a');
  await expect(route).toHaveAttribute('target', '_blank');
  const url = new URL((await route.getAttribute('href'))!);
  expect(url.searchParams.get('travelmode')).toBe('walking');
  await expect(page.getByRole('heading', { name: 'The map couldn’t load.' })).toBeVisible();
  await expect(route).toBeVisible();
  await page
    .getByRole('button', { name: 'Show Museum visit on the schedule', exact: true })
    .click();
  await expect(page.getByRole('list', { name: 'Day schedule' })).toBeVisible();
  await expect(page.locator('.schedule-list li.selected')).toContainText('Museum visit');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Help', exact: true })
    .click();
  await page.getByLabel('Search help').fill('walking route');
  await page.getByRole('link', { name: 'Open your day map →', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Map & directions', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect
    .poll(async () => (await page.locator('#day-locations').boundingBox())?.y ?? 1000)
    .toBeLessThan(100);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Help has searchable task steps, useful destinations and an empty-state recovery', async ({
  page,
}) => {
  await page.goto('/help');
  await page.getByLabel('Search help').fill('walking route');
  await expect(page.locator('.help-guide')).toHaveCount(1);
  await expect(page.locator('.help-guide ol li')).toHaveCount(3);
  await expect(page.locator('.help-guide a.button')).toHaveAttribute('href', '/example');
  await page.getByLabel('Search help').fill('no such guide 938192');
  await expect(page.getByRole('heading', { name: 'No matching guide' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all guides' }).click();
  await expect(page.locator('.help-guide')).toHaveCount(6);
  await page.getByRole('link', { name: 'Go to the planning form', exact: false }).click();
  await expect(page).toHaveURL(/\/plan$/);
});

for (const width of [375, 1440])
  test(`primary text, controls and task layouts are readable and accessible at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 950 });
    await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
    for (const path of ['/plan', '/help', '/example']) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      const tiny = await page
        .locator('main p, main label, main input, main select, .plan-tabs a')
        .evaluateAll((elements) =>
          elements
            .filter(
              (e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16,
            )
            .map((e) => ({
              text: e.textContent?.slice(0, 60),
              size: getComputedStyle(e).fontSize,
            })),
        );
      expect(tiny).toEqual([]);
      expect(
        (
          await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).toEqual([]);
      await page.screenshot({
        path: `test-results/ux-${path.replace('/', '')}-${width}.png`,
        fullPage: true,
      });
    }
  });

test('an early destination click waits for session restoration before applying the city', async ({
  page,
}) => {
  await account(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/session$/, async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('.city-choice').filter({ hasText: 'Rome' }).click();
    release();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.getByLabel('Destination city')).toHaveValue('6');
  } finally {
    release();
  }
});

test('itinerary and help stay usable with enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 1000 });
  for (const path of ['/example', '/help']) {
    await page.goto(path);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '34px';
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await expect(page.locator('h1')).toBeVisible();
  }
});
