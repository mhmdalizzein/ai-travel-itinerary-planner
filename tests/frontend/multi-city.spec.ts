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
    await r.fulfill({ json: { plan } });
  });
  return { granada, seville, bodies };
}

test('a trip can visit several cities, each with its own days and hotel', async ({ page }) => {
  const { seville, bodies } = await cities(page);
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
  const tabs = page.getByRole('group', { name: 'Preview a day' });
  await expect(tabs.getByRole('button').nth(2)).toContainText('Seville');
  await tabs.getByRole('button').nth(2).click();
  await expect(page.locator('.day-city')).toHaveText('Seville');

  // Saved with the account: the server reloads the city from its own records.
  await savedNow(page);
  const [saved] = await savedTrips(page);
  expect(saved.planning?.preferences.cities?.[0]).toMatchObject({
    days: 1,
    destination: { city_name: 'Seville', destination_id: seville.destination_id },
    stay: { label: 'Hotel Giralda ★★★' },
  });

  await page.getByRole('link', { name: 'Hotels', exact: true }).click();
  await expect(page.locator('.stay-cities')).toContainText('Seville');
  await expect(page.locator('.stay-cities')).toContainText('Hotel Giralda');

  // A city the server does not know, or one that takes every day, is refused.
  const forged = structuredClone(saved);
  forged.planning!.preferences.cities![0].destination.destination_id = 987654321;
  expect((await postTrip(page.request, forged)).status()).toBe(422);
  const greedy = structuredClone(saved);
  greedy.planning!.preferences.cities![0].days = 3;
  expect((await postTrip(page.request, greedy)).status()).toBe(422);
});
