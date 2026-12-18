import { test, expect } from './fixtures';
import { account } from './helpers';

import AxeBuilder from '@axe-core/playwright';
import { createRomePlan } from '../../frontend/src/demo/rome';
import { googlePlaceUrl, googleWalkingRoutes } from '../../frontend/src/planner/google-maps';

test('Home leads to one planning form and destination links keep earlier inputs', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByLabel('Destination city')).toHaveCount(0);
  // Home has one way in: Start planning opens the planner.
  await page.getByRole('link', { name: 'Start planning' }).first().click();
  await expect(page).toHaveURL(/\/plan$/);
  await page.getByLabel('Destination city').fill('Paris, France');
  await expect(page.getByText('Back to destinations')).toHaveCount(0);
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await page.getByLabel('Total trip budget').fill('400');
  await page.getByLabel('Your interests', { exact: true }).fill('History');
  await page.getByRole('link', { name: 'Itinerary home', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your whole trip, planned in one place' }),
  ).toBeVisible();
  // Follow a destination link inside the app without reloading the page.
  await page.evaluate(() => {
    history.pushState({}, '', '/plan?destination=6');
    dispatchEvent(new PopStateEvent('popstate'));
  });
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

test('Home answers common questions, Start planning opens the planner, and old Help links land there', async ({
  page,
}) => {
  await page.goto('/help');
  await expect(page).toHaveURL(/\/#questions$/);
  const questions = page.locator('#questions details');
  await expect(questions).toHaveCount(7);
  await questions
    .filter({ hasText: 'Can I book flights and hotels here?' })
    .locator('summary')
    .click();
  await expect(questions.filter({ hasText: 'Can I book flights and hotels here?' })).toContainText(
    'Hotels tabs',
  );
  await expect(page.getByRole('heading', { name: 'Everything the trip needs' })).toBeVisible();
  // Ready-made trips to start from.
  const guides = page.getByRole('list', { name: 'Trip guides' }).getByRole('link');
  await expect(guides).toHaveCount(4);
  await guides.filter({ hasText: 'Rome' }).click();
  await expect(page).toHaveURL(/\/guides\/rome-3$/);
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toBeVisible();
});

for (const width of [375, 1440])
  test(`primary text, controls and task layouts are readable and accessible at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 950 });
    await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
    for (const path of ['/plan', '/', '/example']) {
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
    await page.goto('/plan?destination=6', { waitUntil: 'domcontentloaded' });
    release();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.getByLabel('Destination city')).toHaveValue('Rome, Italy');
  } finally {
    release();
  }
});

test('itinerary and help stay usable with enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 1000 });
  for (const path of ['/example', '/']) {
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

test('switching pages and itinerary tabs starts at the top of the new page', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, 2000));
  await page.getByRole('banner').getByRole('link', { name: 'Plan a trip', exact: true }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.goto('/example');
  const tabs = page.getByRole('navigation', { name: 'Itinerary sections' });
  // Each tab, and the same tab clicked again, opens at the very top.
  for (const name of ['Costs', 'Costs', 'Hotels', 'Packing', 'Itinerary', 'Itinerary']) {
    await page.evaluate(() => window.scrollTo(0, 900));
    await tabs.getByRole('link', { name, exact: true }).click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  }
  // A link to a section still goes to that section.
  await page.getByRole('link', { name: 'Ask for a change ↓' }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
});

test('the planner keeps Clear details in view while scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto('/plan');
  const clear = page.getByRole('button', { name: 'Clear details', exact: true });
  // The test server answers one request at a time; a slow one from an earlier test can delay
  // the page's first load.
  await expect(clear).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(clear).toBeInViewport();
  // A short screen: the summary scrolls inside its panel and the button stays in view.
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(clear).toBeInViewport();
});

test('the Home demonstration loops a recording of the app and can be paused', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const video = page.locator('.home-preview video');
  await expect(video).toHaveAttribute('poster', /demo-poster\.jpg$/);
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute('src', /demo\.webm$/);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.loop && v.muted)).toBe(true);
  const toggle = page.getByRole('button', { name: 'Pause the demonstration', exact: true });
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Play the demonstration' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
});
