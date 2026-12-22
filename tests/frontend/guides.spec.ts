import { test, expect } from './fixtures';
import { quickJourney } from './helpers';
import AxeBuilder from '@axe-core/playwright';
import index from '../../frontend/public/guides/index.json';
import centralEurope from '../../frontend/public/guides/central-europe-7.json';

test('the guides list shows our guides and filters by city and length', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Guides' })
    .click();
  await expect(page).toHaveURL(/\/guides$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Trip guides' })).toBeVisible();
  const cards = page.getByRole('list', { name: 'Guides' }).getByRole('listitem');
  await expect(cards).toHaveCount(index.length);
  expect(index.length).toBeGreaterThanOrEqual(5);
  // Every guide names real places and an estimate, never a guaranteed price.
  for (const guide of index) {
    expect(guide.highlights.length).toBeGreaterThan(0);
    expect(Number(guide.estimated_total)).toBeGreaterThan(0);
  }
  await expect(page.getByText(/\(estimate\)/).first()).toBeVisible();

  await page.getByRole('searchbox', { name: 'City' }).fill('beir');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('2 days in Beirut');
  await page.getByRole('searchbox', { name: 'City' }).fill('nowhere');
  await expect(page.getByText('No guide for that yet.')).toBeVisible();
  await page.getByRole('searchbox', { name: 'City' }).fill('');
  await page.getByRole('button', { name: '1–3 days' }).click();
  await expect(page.getByRole('button', { name: '1–3 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(cards).toHaveCount(index.filter((g) => g.days <= 3).length);
  await page.getByRole('button', { name: 'Any length' }).click();
  // A part of the world, then routes through several cities.
  const parts = page.getByRole('group', { name: 'Part of the world' });
  await parts.getByRole('button', { name: /^Asia/ }).click();
  await expect(cards).toHaveCount(index.filter((g) => g.continent === 'asia').length);
  await page.getByRole('button', { name: 'Several cities' }).click();
  await expect(cards).toHaveCount(
    index.filter((g) => g.continent === 'asia' && (g.route?.length ?? 1) > 1).length,
  );
  await parts.getByRole('button', { name: /^Everywhere/ }).click();
  await page.getByRole('button', { name: 'Any trip' }).click();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
});

test('using a guide asks the departure city and dates, then opens it as your own trip', async ({
  page,
}) => {
  await quickJourney(page);
  await page.goto('/guides');
  await page.getByRole('link', { name: /3 days in Tokyo/ }).click();
  await expect(page).toHaveURL(/\/guides\/tokyo-3$/);
  await expect(page.getByRole('heading', { level: 1, name: '3 days in Tokyo' })).toBeVisible();
  await expect(page.getByText('Flights and the hotel are not included.')).toBeVisible();
  // The full plan is readable before using it.
  await expect(page.getByRole('heading', { name: 'Itinerary' })).toBeVisible();

  // Both answers are required, and the date cannot be in the past.
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page.getByText('Tell us where you’re travelling from.')).toBeVisible();
  await expect(page.getByText('Choose a start date from today on.')).toBeVisible();
  await expect(page).toHaveURL(/\/guides\/tokyo-3$/);
  await page.getByLabel('First day').fill('2020-01-01');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page.getByText('Choose a start date from today on.')).toBeVisible();

  const start = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('First day').fill(start);
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page).toHaveURL(/\/itinerary$/);
  await expect(page.getByRole('heading', { level: 1, name: '3 days in Tokyo' })).toBeVisible();
  const plan = await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((k) => k.startsWith('itinerary.workingPlan'));
    return key ? JSON.parse(sessionStorage.getItem(key) ?? 'null') : null;
  });
  // Visitors keep the working trip in memory only; read it from the page instead.
  const label = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${start}T00:00:00Z`));
  await expect(page.getByText(new RegExp(`^${label}`)).first()).toBeVisible();
  if (plan) {
    expect(plan.id).toMatch(/^trip-/);
    expect(plan.planning.preferences.origin).toBe('Beirut, Lebanon');
    expect(plan.days[0].day_date).toBe(start);
  }
  // Your own trip: it can be changed by writing and saved.
  await expect(page.getByRole('heading', { name: 'Ask for a change' })).toBeVisible();
  await expect(page.getByText('Sign in to save trip')).toBeVisible();
});

test('a guide that does not exist says so', async ({ page }) => {
  await page.goto('/guides/atlantis-9');
  await expect(page.getByRole('heading', { name: 'This guide isn’t available' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'See all guides' })).toBeVisible();
});

test('listed opening hours are checked against the day you will be there', async ({ page }) => {
  const { openDuring, weekly } = await import('../../frontend/src/planner/hours');
  expect(openDuring('Tu-Su 09:30-18:00; Th 09:30-21:45', '2027-05-10', 600, 720)).toBe(false);
  expect(openDuring('Tu-Su 09:30-18:00; Th 09:30-21:45', '2027-05-13', 1200, 1260)).toBe(true);
  expect(openDuring('Mo-Su 18:00-02:00', '2027-05-15', 30, 90)).toBe(true);
  expect(weekly('PH off')).toBeNull();

  await quickJourney(page);
  const use = async (start: string) => {
    await page.goto('/guides/paris-3');
    await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
    await page.getByLabel('First day').fill(start);
    await page.getByRole('button', { name: 'Use this trip' }).click();
    await expect(page).toHaveURL(/\/itinerary$/);
  };
  const orsay = page
    .getByRole('row')
    .filter({ hasText: 'Musée d’Orsay' })
    .or(page.getByRole('row').filter({ hasText: "Musée d'Orsay" }));
  // A Monday: the museum's listed hours say it is closed.
  await use('2027-05-10');
  await expect(
    orsay.getByText(/May be closed at this time: OpenStreetMap lists the hours/),
  ).toBeVisible();
  // The warning offers a swap, written into the chat for that day.
  await orsay.getByRole('link', { name: /Swap it for another place/ }).click();
  await expect(page).toHaveURL(/\/itinerary\?day=1#trip-chat$/);
  await expect(page.locator('#trip-edit-request')).toHaveValue(
    /^On day 1, replace Musée d.Orsay with another sight nearby that is open on Mondays$/,
  );
  // A Tuesday: open at that time.
  await use('2027-05-11');
  await expect(orsay.getByText(/Open then, per OpenStreetMap/)).toBeVisible();
});

test('a guide through several countries shows its route, transport and visa, and every city becomes yours', async ({
  page,
}) => {
  const guide = centralEurope;
  // Each city is looked up again on this installation; answer with the guide's own records.
  const records = [
    guide.plan.details.destination,
    ...guide.plan.planning.preferences.cities.map((c: { destination: unknown }) => c.destination),
  ];
  await page.route('**/api/destinations/resolve', (route) => {
    const query = String(route.request().postDataJSON().query).split(',')[0];
    const found = records.find((d: { city_name: string }) => d.city_name === query);
    return found
      ? route.fulfill({ json: { destination: found } })
      : route.fulfill({ status: 422, json: { error: { message: 'Unknown city.' } } });
  });
  await page.goto('/guides');
  await page.getByRole('link', { name: /Prague, Vienna and Budapest by train/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Prague, Vienna and Budapest by train' }),
  ).toBeVisible();
  const route = page.getByRole('region', { name: 'The route' });
  await expect(route.getByRole('listitem')).toHaveCount(3);
  await expect(route).toContainText('By train, about 4 h');
  await expect(route).toContainText('one Schengen visa covers the whole trip');
  // The move days say how you travel, not a generic "train or coach".
  await page.getByRole('button', { name: /^Day 3/ }).click();
  await expect(page.getByText('Train to Vienna').first()).toBeVisible();

  const start = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('First day').fill(start);
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page).toHaveURL(/\/itinerary$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Prague, Vienna and Budapest by train' }),
  ).toBeVisible();
  await expect(page.getByText('Prague → Vienna → Budapest').first()).toBeVisible();
});
