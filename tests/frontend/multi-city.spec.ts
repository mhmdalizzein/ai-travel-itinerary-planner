import { test, expect } from './fixtures';
import { type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import world from '../fixtures/granada-discovery.json';
import catalog from '../../frontend/src/demo/catalog.json';
import type { Plan } from '../../frontend/src/planner/model';
import { account, postTrip, savedNow, savedTrips } from './helpers';

const root = process.cwd();
const SEVILLE = {
  city_name: 'Seville',
  country_code: 'ES',
  timezone_name: 'Europe/Madrid',
  latitude: 37.3891,
  longitude: -5.9845,
  country_name: 'Spain',
  geonames_id: 2510911,
};

/** A destination row as the resolver would store it; returns it with its database id. */
function seed(d: Record<string, unknown>) {
  const meta = Object.fromEntries(
    Object.entries(d).filter(
      ([k]) => !['destination_id', 'city_name', 'country_code', 'timezone_name'].includes(k),
    ),
  );
  const code = `require 'backend/src/bootstrap.php'; $p=database(); [, $c, $cc, $tz, $m]=$argv; $q=$p->prepare('INSERT INTO destinations (city_name,country_code,timezone_name,location_metadata) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE location_metadata=VALUES(location_metadata)'); $q->execute([$c,$cc,$tz,$m]); $s=$p->prepare('SELECT destination_id FROM destinations WHERE city_name=? AND country_code=?'); $s->execute([$c,$cc]); echo $s->fetchColumn();`;
  const id = Number(
    execFileSync(
      'php',
      [
        '-r',
        code,
        '--',
        String(d.city_name),
        String(d.country_code),
        String(d.timezone_name),
        JSON.stringify(meta),
      ],
      { cwd: root, encoding: 'utf8' },
    ).trim(),
  );
  return { ...d, destination_id: id } as typeof world.details.destination;
}

async function cities(page: Page) {
  const granada = seed(world.details.destination);
  const seville = seed(SEVILLE);
  const bodies: { preferences: { cities?: { destination: { destination_id: number } }[] } }[] = [];
  await page.route('**/api/destinations/resolve', (r) => {
    const query: string = r.request().postDataJSON().query;
    return r.fulfill({ json: { destination: /seville/i.test(query) ? seville : granada } });
  });
  // The planner's reply: two days in Granada, then the move and a day in Seville.
  await page.route('**/api/planning/discover', async (r) => {
    const body = r.request().postDataJSON();
    bodies.push(body);
    const plan = structuredClone(world) as unknown as Plan;
    plan.title = 'Granada and Seville';
    plan.details.destination = granada;
    plan.details.interests = catalog.interests.filter((i) =>
      body.details.interest_ids.includes(i.interest_id),
    );
    plan.details.budget_amount = body.details.budget_amount;
    plan.details.currency_code = body.details.currency_code;
    plan.planning!.preferences = {
      ...body.preferences,
      cities: [
        {
          ...body.preferences.cities[0],
          stay: { label: 'Hotel Giralda ★★★', latitude: 37.386, longitude: -5.992 },
        },
      ],
    };
    plan.days[2].day_title = 'Santa Cruz';
    // Day 3 is spent in Seville: move its stops there, keeping their distances.
    for (const a of plan.days[2].activities)
      if (a.place) {
        a.place.latitude += 37.386 - 37.17694444;
        a.place.longitude += -5.99 + 3.58527778;
      }
    await r.fulfill({ json: { plan } });
  });
  return { granada, seville, bodies };
}

test('a trip can visit several cities, each with its own days and hotel', async ({ page }) => {
  const { granada, seville, bodies } = await cities(page);
  // Each city's own weather: dry in Granada, rain in Seville.
  const weatherAsked: string[] = [];
  await page.route('**/api/weather?*', (r) => {
    const q = new URL(r.request().url()).searchParams;
    weatherAsked.push(`${q.get('destination_id')} ${q.get('start_date')} ${q.get('end_date')}`);
    const wet = q.get('destination_id') === String(seville.destination_id);
    const days = [];
    for (
      let d = new Date(`${q.get('start_date')}T12:00:00Z`);
      d.toISOString().slice(0, 10) <= q.get('end_date')!;
      d.setUTCDate(d.getUTCDate() + 1)
    )
      days.push({
        date: d.toISOString().slice(0, 10),
        condition: wet ? 'Rain' : 'Clear',
        high_c: wet ? 21 : 26,
        low_c: 12,
        rain_chance: wet ? 80 : 0,
      });
    return r.fulfill({ json: { kind: 'forecast', days } });
  });
  // The way there is one way; the way home leaves from the last city.
  const way = (title: string, link: string) => ({
    mode: 'flight',
    title,
    airports: '',
    minutes: 300,
    price: null,
    link,
    link_label: 'Live fares on Google Flights ↗',
    second_link: '',
    second_label: '',
  });
  await page.route('**/api/getting-there', (r) =>
    r.fulfill({
      json: {
        origin: 'Beirut, Lebanon',
        distance_km: 3300,
        same_country: false,
        options: [way('Fly Beirut → Granada', 'https://www.google.com/travel/flights?q=out')],
        home: {
          from: 'Seville',
          options: [way('Fly Seville → Beirut', 'https://www.google.com/travel/flights?q=home')],
        },
        message: 'Times are estimates.',
      },
    }),
  );
  await account(page);
  await page.goto('/plan');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Destination city').fill('Granada, Spain');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: '+ Add another city', exact: true }).click();
  await page.getByLabel('City 2', { exact: true }).fill('Seville');
  await expect(page.getByText('Granada: 2 days → Seville: 1 day', { exact: false })).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.city-stops').analyze()).violations).toEqual([]);

  // Shortening the trip leaves no day for the first city: the planner says so.
  await page.getByLabel('End date', { exact: true }).fill('2027-04-12');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.locator('#cities-error')).toContainText('at least one day for Granada');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');

  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await page.getByLabel('Total trip budget').fill('400');
  await page.getByLabel('Currency', { exact: true }).fill('EUR');
  await page.getByLabel('Your interests', { exact: true }).fill('Moorish palaces and flamenco');
  await page.getByRole('button', { name: 'Next: Your days', exact: false }).click();
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
  await expect(page.locator('.answers-table')).toContainText('Granada: 2 days → Seville: 1 day');

  await page.getByRole('button', { name: 'Build itinerary', exact: true }).first().click();
  await expect(page.locator('.destination-label')).toHaveText('Granada → Seville');
  expect(bodies[0].preferences.cities).toEqual([
    expect.objectContaining({
      days: 1,
      destination: expect.objectContaining({ destination_id: seville.destination_id }),
    }),
  ]);
  // The route strip jumps to each city's first day.
  const route = page.getByRole('list', { name: 'Your route' });
  await expect(route).toContainText('Beirut');
  await route.getByRole('button', { name: /Seville/ }).click();
  await expect(page.locator('.day-city')).toHaveText('Seville');
  await route.getByRole('button', { name: /Granada/ }).click();
  await expect(route.getByRole('button', { name: /Granada/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect((await new AxeBuilder({ page }).include('.route-strip').analyze()).violations).toEqual([]);
  await expect(page.locator('.getting-home')).toContainText('Going home from Seville');
  await expect(page.locator('.getting-home')).toContainText('Fly Seville → Beirut');
  const tabs = page.getByRole('group', { name: 'Preview a day' });
  await expect(tabs.getByRole('button').nth(2)).toContainText('Seville');
  await tabs.getByRole('button').nth(2).click();
  await expect(page.locator('.day-city')).toHaveText('Seville');
  await expect(page.locator('.day-weather')).toContainText('Rain · 21° / 12°');
  await tabs.getByRole('button').nth(0).click();
  await expect(page.locator('.day-weather')).toContainText('Clear · 26° / 12°');
  expect(weatherAsked).toEqual(
    expect.arrayContaining([
      `${granada.destination_id} 2027-04-12 2027-04-13`,
      `${seville.destination_id} 2027-04-14 2027-04-14`,
    ]),
  );

  // Saved with the account: the server reloads the city from its own records.
  await savedNow(page);
  const [saved] = await savedTrips(page);
  expect(saved.planning?.preferences.cities?.[0]).toMatchObject({
    days: 1,
    destination: { city_name: 'Seville', destination_id: seville.destination_id },
    stay: { label: 'Hotel Giralda ★★★' },
  });

  // Hotels: one section per city, each with its own nights and picks.
  const pickedFor: number[] = [];
  await page.route('**/api/hotels/pick', (r) => {
    const city = r.request().postDataJSON().city ?? 0;
    pickedFor.push(city);
    const name = city ? 'Hotel Triana' : 'Alhambra Palace';
    return r.fulfill({
      json: {
        tier: 'mid',
        tier_label: 'Mid-range',
        about: '3–4 stars',
        daily_eur: 133,
        source: 'OpenStreetMap',
        picks: [
          {
            name,
            kind: 'Hotel',
            stars: 3,
            latitude: city ? 37.3846 : 37.176,
            longitude: city ? -5.999 : -3.59,
            website: '',
            source: 'https://www.openstreetmap.org/node/4242',
            walk_minutes: 9,
            matches: true,
          },
        ],
      },
    });
  });
  await page.getByRole('link', { name: 'Hotels', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Where to stay', exact: true })).toBeVisible();
  const inSeville = page.locator('#stay-city-1');
  await expect(inSeville.getByRole('heading', { name: 'Seville', exact: true })).toBeVisible();
  await expect(inSeville).toContainText('Day 3');
  await expect(inSeville).toContainText('Hotel Giralda');
  await expect(page.locator('#stay-city-0')).toContainText('2 nights');
  // The trip ends in Seville the day it arrives, so there is no night to book there.
  await expect(inSeville).toContainText('no night');
  await expect(page.locator('#stay-city-0 .hotel-pick')).toContainText('Alhambra Palace');
  await expect(
    page.locator('#stay-city-0').getByRole('link', { name: 'Booking.com ↗' }),
  ).toHaveAttribute('href', /checkin=2027-04-12&checkout=2027-04-14/);
  expect(pickedFor).toEqual([0]);
  expect((await new AxeBuilder({ page }).include('.hotel-search').analyze()).violations).toEqual(
    [],
  );

  // A hotel change written on day 3 changes Seville's hotel and day 3 only.
  await page.goto('/itinerary?day=3');
  const chat = page.getByLabel('What would you like to change?');
  await chat.fill('I’m staying at Hotel Triana in Seville');
  await page.getByRole('button', { name: 'Preview change', exact: false }).click();
  await expect(page.locator('.trip-chat')).toContainText('Place to stay in Seville');
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await savedNow(page);
  const [moved] = await savedTrips(page);
  expect(moved.planning?.preferences.cities?.[0].stay?.label).toContain('Hotel Triana');
  expect(moved.planning?.preferences.stay).toEqual(saved.planning?.preferences.stay);
  const shape = (p: Plan) =>
    p.days.slice(0, 2).map((d) => d.activities.map((a) => [a.title, a.start_time, a.end_time]));
  expect(shape(moved)).toEqual(shape(saved));

  // Costs adds up each city on its own days.
  await page.getByRole('link', { name: 'Costs', exact: true }).click();
  const byCity = page.getByRole('region', { name: 'By city' });
  await expect(byCity.getByRole('row')).toHaveCount(3);
  await expect(byCity.getByRole('row').nth(1)).toContainText('Granada');
  await expect(byCity.getByRole('row').nth(2)).toContainText('Seville');
  await expect(page.locator('.daily-costs li').nth(2)).toContainText('Seville');

  // Packing names both cities; Flights lists every journey, one way each.
  await page.route('**/api/packing', (r) =>
    r.fulfill({
      json: {
        groups: [{ title: 'Essentials', items: [{ text: 'Passport or ID', reason: '' }] }],
        mode: 'rules',
        weather: { kind: 'forecast' },
      },
    }),
  );
  await page.getByRole('link', { name: 'Packing', exact: true }).click();
  await expect(page.locator('.packing-head')).toContainText(
    'Based on the forecast in Granada and Seville',
  );
  await page.getByRole('link', { name: 'Flights', exact: true }).click();
  await expect(page.locator('#flight-type')).toHaveValue('oneway');
  const legs = page.locator('.trip-leg');
  await expect(legs).toHaveCount(3);
  await expect(legs.nth(0)).toContainText('Beirut → Granada');
  await expect(legs.nth(1)).toContainText('Day 3');
  await expect(legs.nth(1)).toContainText('Granada → Seville');
  await expect(legs.nth(1)).toContainText('Train or coach');
  await expect(legs.nth(2)).toContainText('Seville → Beirut');
  await expect(legs.nth(2).getByRole('link', { name: 'Google Flights ↗' })).toHaveAttribute(
    'href',
    /Seville.*Beirut.*2027-04-14/,
  );
  expect((await new AxeBuilder({ page }).include('.trip-legs').analyze()).violations).toEqual([]);

  // A city the server does not know, or one that takes every day, is refused.
  const forged = structuredClone(saved);
  forged.planning!.preferences.cities![0].destination.destination_id = 987654321;
  expect((await postTrip(page.request, forged)).status()).toBe(422);
  const greedy = structuredClone(saved);
  greedy.planning!.preferences.cities![0].days = 3;
  expect((await postTrip(page.request, greedy)).status()).toBe(422);
});
