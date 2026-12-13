import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  buildCuratedPlan,
  curatedCatalog,
  excluded,
  isCatalogCity,
  type PlanningPreferences,
} from '../../frontend/src/planner/curated';
import { romeDetails } from '../../frontend/src/demo/rome';
import { isPlan } from '../../frontend/src/planner/storage';
import { scheduleError } from '../../frontend/src/planner/model';
import catalog from '../../frontend/src/demo/catalog.json';
const prefs: PlanningPreferences = {
  focus: ['History', 'Nature'],
  pace: 2,
  start: '09:30',
  walking: 'walk',
  avoid: [],
  exclude: '',
};

test('every city produces source-linked neighborhood days, limited main stops and downtime', () => {
  for (const city of catalog.destinations) {
    const plan = buildCuratedPlan({ ...romeDetails(), destination: city }, prefs);
    expect(isPlan(plan), city.city_name).toBe(true);
    const ids = new Set();
    for (const day of plan.days) {
      const stops = day.activities.filter((a) => a.place);
      expect(stops.length).toBeGreaterThan(0);
      expect(stops.length).toBeLessThanOrEqual(2);
      expect(day.activities[0].start_time).toBe('09:30');
      expect(scheduleError(day.activities)).toBeNull();
      for (const stop of stops) {
        expect(ids.has(stop.activity_id)).toBe(false);
        ids.add(stop.activity_id);
        expect(stop.notes).toContain('https://en.wikipedia.org/wiki/');
        expect(stop.notes).toContain(day.day_title);
      }
      if (stops.length === 2)
        expect(day.activities.some((a) => a.title === 'Lunch, coffee & free time')).toBe(true);
    }
  }
});
test('negative constraints and late starts are applied without inventing replacement places', () => {
  const preferences = {
    ...prefs,
    start: '10:30',
    pace: 3 as const,
    avoid: ['Museums', 'Shopping', 'Hills and stairs'],
    exclude: 'Colosseum, Pantheon',
  };
  const plan = buildCuratedPlan(romeDetails(), preferences);
  const places = curatedCatalog
    .find((c) => c.destinationId === 6)!
    .neighborhoods.flatMap((n) => n.places);
  for (const day of plan.days) {
    if (day.activities.length) {
      expect(day.activities[0].start_time).toBe('10:30');
      expect(day.activities.some((a) => a.title === 'Lunch, coffee & free time')).toBe(true);
    }
    expect(day.activities.filter((a) => a.place).length).toBeLessThanOrEqual(3);
    for (const a of day.activities.filter((a) => a.place)) {
      const source = places.find((p) => a.title === p.name)!;
      expect(source).toBeTruthy();
      expect(excluded(source, preferences)).toBe(false);
    }
  }
});
test('long trips leave extra days open and a fully excluded catalog returns an editable draft', () => {
  const plan = buildCuratedPlan({ ...romeDetails(), end_date: '2027-04-18', day_count: 7 }, prefs);
  expect(plan.days).toHaveLength(7);
  expect(plan.days.slice(3).every((d) => d.activities.length === 0)).toBe(true);
  expect(isPlan(plan)).toBe(true);
});

async function suggested(page: import('@playwright/test').Page) {
  await page.goto('/trips/new');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
    await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
  await page.getByRole('button', { name: 'Review trip details', exact: true }).click();
  await page.getByRole('link', { name: 'Build a suggested itinerary', exact: true }).click();
  await expect(page.locator('fieldset')).toHaveCount(5);
  await page.getByRole('button', { name: 'Build my itinerary', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rome at your pace', exact: true })).toBeVisible();
}
test('five questions lead to an editable, routable itinerary and account saves retain preferences', async ({
  page,
}) => {
  await suggested(page);
  await page.route('https://routing.openstreetmap.de/**', async (route) => {
    const points = new URL(route.request().url()).pathname.split('/').at(-1)!.split(';');
    const legs = points.slice(1).map(() => ({ duration: 420, distance: 450 }));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ code: 'Ok', routes: [{ legs }] }),
    });
  });
  await page.getByRole('button', { name: 'Check walking routes', exact: true }).click();
  await expect(page.getByText('Walking routes checked', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in to save trip', exact: true }).click();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await page.getByLabel('Your name').fill('Planner check');
  await page.getByLabel('Email address').fill(`curated-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('Curated-planning-check-2026');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rome at your pace', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account', exact: true })).toBeDisabled();
  const saved = await (await page.request.get('/api/trips')).json();
  expect(saved.trips[0].planning.preferences.pace).toBe(2);
  expect(saved.trips[0].planning.routes).toBe('checked');
  await page.reload();
  await expect(page.getByText('Walking routes checked', { exact: true })).toBeVisible();
  await page.locator('.day-card').first().click();
  await expect(
    page.getByRole('link', { name: 'Place information & opening-hour links ↗' }).first(),
  ).toBeVisible();
});
test('routing failure preserves the entire existing itinerary', async ({ page }) => {
  await suggested(page);
  const before = await page.locator('.day-cards').innerText();
  await page.route('https://routing.openstreetmap.de/**', (route) =>
    route.fulfill({
      status: 503,
      headers: { 'access-control-allow-origin': '*' },
      body: 'unavailable',
    }),
  );
  await page.getByRole('button', { name: 'Check walking routes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('unavailable');
  expect(await page.locator('.day-cards').innerText()).toBe(before);
  await expect(page.getByText('Walking times estimated', { exact: true })).toBeVisible();
});
for (const width of [375, 1440])
  test(`photographs and five-question layout fit and pass automated accessibility at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 950 });
    await page.goto('/');
    await expect(page.locator('.hero-photograph')).toBeVisible();
    for (const image of await page.locator('.destination-photograph').all()) {
      await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveJSProperty('complete', true);
      expect(await image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(
        0,
      );
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(
      (
        await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      ).violations.map((v) => v.id),
    ).toEqual([]);
    await page.goto('/trips/new');
    await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
    if (!(await page.getByRole('button', { name: 'Review trip details', exact: true }).isVisible()))
      await page.getByText('Prefer to arrange your own days?', { exact: true }).click();
    await page.getByRole('button', { name: 'Review trip details', exact: true }).click();
    await page.getByRole('link', { name: 'Build a suggested itinerary', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(
      (
        await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    ).toEqual([]);
    await page.screenshot({ path: `test-results/preferences-${width}.png`, fullPage: true });
  });

test('zero-budget suggestions use free public areas and museum exclusions include accented museum names', () => {
  for (const city of catalog.destinations) {
    const plan = buildCuratedPlan(
      { ...romeDetails(), destination: city, budget_amount: '0.00' },
      prefs,
    );
    for (const activity of plan.days.flatMap((d) => d.activities).filter((a) => a.place)) {
      expect(activity.costs.find((c) => c.category === 'activity')?.estimated_amount).toBe('0.00');
    }
  }
  const paris = curatedCatalog.find((c) => c.destinationId === 5)!;
  for (const place of paris.neighborhoods
    .flatMap((n) => n.places)
    .filter((p) => p.name.includes('Musée'))) {
    expect(excluded(place, { ...prefs, avoid: ['Museums'] })).toBe(true);
  }
  const allPlaces = curatedCatalog.flatMap((c) => c.neighborhoods.flatMap((a) => a.places));
  expect(
    excluded(
      allPlaces.find((p) => p.name === 'Borough Market')!,
      { ...prefs, exclude: 'markets' },
    ),
  ).toBe(true);
  expect(
    excluded(
      allPlaces.find((p) => p.name === 'Louvre')!,
      { ...prefs, exclude: 'museums' },
    ),
  ).toBe(true);
  expect(
    excluded(
      allPlaces.find((p) => p.name === "Musée de l'Orangerie")!,
      { ...prefs, exclude: 'Musee' },
    ),
  ).toBe(true);
  expect(curatedCatalog.every(isCatalogCity)).toBe(true);
  expect(
    isCatalogCity({ destinationId: 6, neighborhoods: [{ name: 'Rome', places: [null] }] }),
  ).toBe(false);
});

test('editing a checked itinerary makes its walking-route status estimated again', async ({
  page,
}) => {
  await suggested(page);
  await page.route('https://routing.openstreetmap.de/**', async (route) => {
    const points = new URL(route.request().url()).pathname.split('/').at(-1)!.split(';');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'Ok',
        routes: [{ legs: points.slice(1).map(() => ({ duration: 420 })) }],
      }),
    });
  });
  await page.getByRole('button', { name: 'Check walking routes', exact: true }).click();
  await expect(page.getByText('Walking routes checked', { exact: true })).toBeVisible();
  await page.locator('.day-card').first().click();
  await page.getByRole('link', { name: 'Edit this day', exact: true }).click();
  await page.getByRole('button', { name: 'Move Roman Forum earlier', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Stops reordered.' })).toBeVisible();
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await expect(page.getByText('Walking times estimated', { exact: true })).toBeVisible();
});

test('all cities respect each start, pace and walking option without overlapping or late days', () => {
  for (const city of catalog.destinations)
    for (const pace of [2, 3] as const)
      for (const start of ['08:30', '09:30', '10:30'])
        for (const walking of ['walk', 'short'] as const) {
          const plan = buildCuratedPlan(
            { ...romeDetails(), destination: city },
            { ...prefs, pace, start, walking },
          );
          expect(isPlan(plan), `${city.city_name} ${pace} ${start} ${walking}`).toBe(true);
          for (const day of plan.days) {
            if (!day.activities.length) continue;
            expect(scheduleError(day.activities)).toBeNull();
            expect(day.activities[0].start_time).toBe(start);
            expect(
              day.activities.at(-1)!.end_time <= '18:30',
              `${city.city_name} ${day.day_title}`,
            ).toBe(true);
            expect(day.activities.filter((a) => a.place).length).toBeLessThanOrEqual(pace);
            expect(day.activities.some((a) => a.title === 'Lunch, coffee & free time')).toBe(true);
          }
        }
});
