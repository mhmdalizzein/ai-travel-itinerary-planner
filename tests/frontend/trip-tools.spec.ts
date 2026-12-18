import { readFile } from 'node:fs/promises';
import { createRomePlan } from '../../frontend/src/demo/rome';
import { planCalendar } from '../../frontend/src/planner/calendar';
import { test, expect } from './fixtures';

test('Add to calendar exports every stop in the destination time zone', async ({ page }) => {
  await page.goto('/example');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Add to calendar', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('rome-itinerary.ics');
  const ics = await readFile((await file.path())!, 'utf8');
  expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(10);
  expect(ics).toContain('DTSTART;TZID=Europe/Rome:20270412T090000');
  expect(ics).toContain('SUMMARY:Museum visit');
  expect(ics.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  await expect(page.getByRole('status').filter({ hasText: 'Calendar file' })).toBeVisible();
});

test('print shows the whole trip and hides the screen-only workspace', async ({ page }) => {
  await page.goto('/example');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-itinerary')).toBeVisible();
  await expect(page.locator('.print-day')).toHaveCount(3);
  await expect(page.locator('.print-itinerary')).toContainText('A slower final day');
  for (const hidden of ['.site-header', '.trip-chat', '.trip-tools', '.itinerary-preview'])
    await expect(page.locator(hidden)).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('.print-itinerary')).toBeHidden();
});

test('Share copies a readable itinerary on desktop', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/example');
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Itinerary copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Three days in Rome');
  expect(copied).toContain('Museum visit');
});

test('idea chips add phrases to written answers without replacing them', async ({ page }) => {
  await page.goto('/plan');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
  await page.getByRole('button', { name: 'Change interests', exact: true }).click();
  const interests = page.getByLabel('Your interests', { exact: true });
  await expect(interests).toHaveValue('History, local food, walking');
  const ideas = page.getByRole('group', { name: 'Interest ideas' });
  await expect(ideas.getByRole('button', { name: '+ History' })).toHaveCount(0);
  await ideas.getByRole('button', { name: '+ Markets' }).click();
  await expect(interests).toHaveValue('History, local food, walking, markets');
  await expect(ideas.getByRole('button', { name: '+ Markets' })).toHaveCount(0);
});

test('change chat suggestions fill the request box', async ({ page }) => {
  await page.goto('/example');
  await page.getByRole('button', { name: 'I’m tired: make day 1 easier', exact: true }).click();
  await expect(page.getByLabel('What would you like to change?')).toHaveValue(
    'I’m tired: make day 1 easier',
  );
  await expect(page.getByLabel('What would you like to change?')).toBeFocused();
});

test('calendar lines fold within 75 bytes without splitting accented characters', () => {
  const plan = createRomePlan();
  plan.days[0].activities[0].title = 'Visite guidée — Église Saint-Étienne et ses fresques '.repeat(
    4,
  );
  const ics = planCalendar(plan);
  const lines = ics.split('\r\n');
  expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  const unfolded = ics.replace(/\r\n /g, '');
  expect(unfolded).toContain(
    `SUMMARY:${'Visite guidée — Église Saint-Étienne et ses fresques '.repeat(4)}`,
  );
});

test('each day shows its forecast, or a labelled past year, with the source', async ({ page }) => {
  let query: URLSearchParams | null = null;
  await page.route('**/api/weather?*', (route) => {
    query = new URL(route.request().url()).searchParams;
    return route.fulfill({
      json: {
        kind: 'past',
        observed_year: 2026,
        source: 'Open-Meteo',
        days: [
          { date: '2027-04-12', condition: 'Cloudy', high_c: 26, low_c: 11, rain_mm: 0 },
          { date: '2027-04-13', condition: 'Rain', high_c: 22, low_c: 15, rain_mm: 6.7 },
        ],
      },
    });
  });
  await page.goto('/example');
  const line = page.locator('.day-weather');
  await expect(line).toContainText('On this date in 2026: Cloudy · 26° / 11° · no rain');
  expect(query!.get('start_date')).toBe('2027-04-12');
  expect(query!.get('destination_id')).toBe('6');
  await page.getByRole('button', { name: /^Day 2/ }).click();
  await expect(line).toContainText('Rain · 22° / 15° · 6.7 mm rain');
  await page.getByRole('button', { name: /^Day 3/ }).click();
  await expect(line).toHaveCount(0);
});

test('the weather route validates dates and destinations on the server', async ({ page }) => {
  for (const query of [
    'destination_id=6&start_date=2027-04-14&end_date=2027-04-12',
    'destination_id=6&start_date=2027-02-30&end_date=2027-03-02',
    'destination_id=abc&start_date=2027-04-12&end_date=2027-04-14',
    'destination_id=6&start_date=2027-01-01&end_date=2027-03-01',
  ])
    expect((await page.request.get(`/api/weather?${query}`)).status(), query).toBe(422);
  expect(
    (
      await page.request.get(
        '/api/weather?destination_id=999999&start_date=2027-04-12&end_date=2027-04-14',
      )
    ).status(),
  ).toBe(404);
});

test('a trip links to flights and a place to stay, with the best area and prefilled hotel searches', async ({
  page,
}) => {
  await page.goto('/example');
  const checklist = page.getByRole('region', { name: 'Before you go' });
  await expect(checklist).toContainText('Compare current prices to Rome');
  await expect(checklist).toContainText('2 nights · best area and prices');
  await checklist.getByRole('link', { name: /Place to stay/ }).click();
  await expect(page.getByRole('heading', { name: 'Where to stay in Rome' })).toBeVisible();
  await expect(page.locator('.stay-area')).toContainText('centre around');
  await expect(page.getByRole('link', { name: /Hotels near/ })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\/search\/hotels\/@41\.\d+,12\.\d+,15z$/,
  );
  await page.getByLabel('Guests').selectOption('3');
  const booking = new URL(
    (await page.getByRole('link', { name: /Booking\.com/ }).getAttribute('href'))!,
  );
  expect(booking.hostname).toBe('www.booking.com');
  expect(booking.searchParams.get('checkin')).toBe('2027-04-12');
  expect(booking.searchParams.get('checkout')).toBe('2027-04-14');
  expect(booking.searchParams.get('group_adults')).toBe('3');
  expect(booking.searchParams.get('ss')).toContain('Rome');
  const airbnb = new URL((await page.getByRole('link', { name: /Airbnb/ }).getAttribute('href'))!);
  expect(airbnb.searchParams.get('adults')).toBe('3');
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Flights', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Flights to Rome' })).toBeVisible();
});

test('the Hotels tab picks real hotels for the budget and can start the days there', async ({
  page,
}) => {
  let sent: { plan?: { details?: { budget_amount?: string } } } = {};
  await page.unroute('**/api/hotels/pick');
  await page.route('**/api/hotels/pick', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({
      json: {
        tier: 'mid',
        tier_label: 'Mid-range',
        about: '3–4★ hotels',
        daily_eur: 98,
        picks: [
          {
            name: 'Albergo Centrale',
            kind: 'Hotel',
            stars: 4,
            latitude: 41.899,
            longitude: 12.477,
            website: 'https://centrale.example',
            source: 'https://www.openstreetmap.org/node/1',
            walk_minutes: 6,
            matches: true,
          },
          {
            name: 'Casa Piccola',
            kind: 'Guest house',
            stars: null,
            latitude: 41.9,
            longitude: 12.48,
            website: '',
            source: 'https://www.openstreetmap.org/node/2',
            walk_minutes: 9,
            matches: false,
          },
        ],
      },
    });
  });
  await page.goto('/example');
  await expect(page.getByRole('region', { name: 'Before you go' })).toContainText(
    'Mid-range pick: Albergo Centrale ★★★★',
  );
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Hotels', exact: true })
    .click();
  const picks = page.getByRole('region', { name: 'Picked for your budget' });
  await expect(picks).toContainText('about $107 a day, so these are mid-range picks: 3–4★ hotels');
  expect(sent.plan?.details?.budget_amount).toBeTruthy();
  const items = picks.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('★★★★ Hotel · about 6 min walk');
  await expect(items.nth(1)).toContainText('Guest house');
  await expect(items.nth(1).getByRole('link', { name: /Hotel website/ })).toHaveCount(0);
  const prices = new URL(
    (await items
      .first()
      .getByRole('link', { name: /Check prices/ })
      .getAttribute('href'))!,
  );
  expect(prices.hostname).toBe('www.booking.com');
  expect(prices.searchParams.get('ss')).toBe('Albergo Centrale, Rome');
  expect(prices.searchParams.get('checkin')).toBe('2027-04-12');
  await items.first().getByRole('button', { name: 'Start my days here' }).click();
  await expect(page).toHaveURL(/\/itinerary/);
  await expect(page.getByLabel('What would you like to change?')).toHaveValue(
    'I’m staying at Albergo Centrale',
  );
  await expect(page.getByLabel('What would you like to change?')).toBeFocused();
});

test('hotel picks that are unavailable leave the price searches working', async ({ page }) => {
  await page.goto('/example');
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Hotels', exact: true })
    .click();
  await expect(page.getByRole('region', { name: 'Picked for your budget' })).toContainText(
    'Hotel suggestions are unavailable right now.',
  );
  await expect(page.getByRole('link', { name: /Booking\.com/ })).toBeVisible();
});

test('each trip has a packing list from its weather and plans, with ticks kept per trip', async ({
  page,
}) => {
  await page.route('**/api/weather?*', (route) =>
    route.fulfill({ status: 503, json: { error: { message: 'Weather is unavailable.' } } }),
  );
  let requests = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/packing')) requests++;
  });
  await page.goto('/example');
  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Packing', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Packing list' })).toBeVisible();
  const essentials = page.getByRole('group', { name: 'Essentials' });
  await expect(essentials.getByText('Passport or ID')).toBeVisible();
  await expect(essentials.getByText('Clothes for 3 days')).toBeVisible();
  await expect(page.getByRole('group', { name: 'For your plans' })).toContainText(
    'Comfortable walking shoes',
  );
  await expect(page.getByText(/0 of \d+ packed/)).toBeVisible();
  await essentials.getByRole('checkbox', { name: /Passport or ID/ }).check();
  await expect(page.getByText(/1 of \d+ packed/)).toBeVisible();
  // Development mode starts effects twice; what matters is that it settles, not loops.
  const settled = requests;
  expect(settled).toBeLessThanOrEqual(2);
  await page.waitForTimeout(1500);
  expect(requests).toBe(settled);
  const stored = await page.evaluate(() =>
    Object.entries(localStorage).filter(([k]) => k.startsWith('packing:')),
  );
  expect(stored).toHaveLength(1);
  expect(JSON.parse(stored[0][1])).toEqual(['Passport or ID']);
});
