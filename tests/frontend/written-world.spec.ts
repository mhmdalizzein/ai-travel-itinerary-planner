import { test, expect } from './fixtures';
import { type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import world from '../fixtures/granada-discovery.json';
import catalog from '../../frontend/src/demo/catalog.json';
import { minutes, clock } from '../../frontend/src/planner/model';
import { account, savedTrips } from './helpers';
const root = process.cwd();
const text = 'Moorish architecture, local ceramics, poetry and quiet places for photography';
const style = 'Relaxed days with two main visits, coffee breaks and time for photos';
function seedGranada() {
  const d = world.details.destination;
  const meta = Object.fromEntries(
    Object.entries(d).filter(
      ([k]) => !['destination_id', 'city_name', 'country_code', 'timezone_name'].includes(k),
    ),
  );
  const code = `require 'backend/src/bootstrap.php'; $p=database(); $m=$argv[1]; $q=$p->prepare('INSERT INTO destinations (city_name,country_code,timezone_name,location_metadata) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE location_metadata=VALUES(location_metadata)'); $q->execute(['Granada','ES','Europe/Madrid',$m]); echo $p->query("SELECT destination_id FROM destinations WHERE city_name='Granada' AND country_code='ES'")->fetchColumn();`;
  const id = Number(
    execFileSync('php', ['-r', code, JSON.stringify(meta)], { cwd: root, encoding: 'utf8' }).trim(),
  );
  return { ...d, destination_id: id };
}
test('a name that matches several places offers them as choices', async ({ page }) => {
  const destination = seedGranada();
  const queries: string[] = [];
  await page.route('**/api/destinations/resolve', (r) => {
    const query = r.request().postDataJSON().query;
    queries.push(query);
    if (query === 'Granada')
      return r.fulfill({
        status: 422,
        json: {
          error: {
            message: 'There are several matches. Pick the one you mean.',
            fields: {
              choice_1: 'Granada, Andalusia, Spain',
              choice_2: 'Granada, Granada, Nicaragua',
            },
          },
        },
      });
    return r.fulfill({ json: { destination } });
  });
  await page.goto('/plan');
  await page.getByLabel('Destination city').fill('Granada');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  const choices = page.getByRole('group', { name: 'Matching places' });
  await expect(choices.getByRole('button')).toHaveCount(2);
  await choices.getByRole('button', { name: 'Granada, Andalusia, Spain' }).click();
  await expect(page.getByLabel('Total trip budget')).toBeVisible();
  expect(queries).toEqual(['Granada', 'Granada, Andalusia, Spain']);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue(/Granada/);
  await expect(page.getByRole('group', { name: 'Matching places' })).toHaveCount(0);
});

async function fixture(page: Page) {
  const destination = seedGranada();
  await page.route('**/api/destinations/resolve', (r) => r.fulfill({ json: { destination } }));
  await page.route('**/api/planning/discover', async (r) => {
    const body = r.request().postDataJSON();
    const plan = structuredClone(world);
    plan.details.destination = destination;
    plan.details.interests = catalog.interests.filter((i) =>
      body.details.interest_ids.includes(i.interest_id),
    );
    plan.details.budget_amount = body.details.budget_amount;
    plan.details.currency_code = body.details.currency_code;
    plan.planning.preferences = body.preferences;
    for (const day of plan.days) {
      const delta = minutes(body.preferences.start) - minutes(day.activities[0].start_time);
      for (const a of day.activities) {
        a.start_time = clock(minutes(a.start_time) + delta);
        a.end_time = clock(minutes(a.end_time) + delta);
      }
    }
    await r.fulfill({ json: { plan } });
  });
  return destination;
}
async function enter(page: Page) {
  await page.goto('/plan');
  await page.getByLabel('Destination city').fill('Granada, Spain');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await page.getByLabel('Total trip budget').fill('400');
  await page.getByLabel('Currency', { exact: true }).fill('EUR');
  await page.getByLabel('Your interests', { exact: true }).fill(text);
}
async function review(page: Page) {
  await page.getByRole('button', { name: 'Next: Your days', exact: false }).click();
  await page.getByLabel('How would you like your days to feel?').fill(style);
  await page.getByLabel('Earliest activity').fill('10:15');
  await page.getByRole('button', { name: 'Next: Things to skip', exact: false }).click();
  await page.getByLabel('What should we leave out?').fill('No shopping malls or nightlife');
  await page.getByRole('button', { name: 'Next: Review', exact: false }).click();
}

test('the whole questionnaire uses written answers and has no destination, interests or walking selectors', async ({
  page,
}) => {
  await fixture(page);
  await enter(page);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await review(page);
  await expect(page.locator('.answers-table')).toContainText('Granada, Spain');
  await expect(page.locator('.answers-table')).toContainText(text);
  await expect(page.locator('.answers-table')).toContainText(style);
  await expect(page.locator('main')).not.toContainText('Shorter walks between stops');
  await page.getByRole('button', { name: 'Change interests', exact: true }).click();
  await expect(page.getByLabel('Your interests', { exact: true })).toHaveValue(text);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByLabel('Destination city')).toHaveValue('Granada, Spain');
});

test('a source-listed Granada itinerary saves and reopens with its destination and exact written preferences', async ({
  page,
}) => {
  await account(page);
  await fixture(page);
  await enter(page);
  await review(page);
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await expect(page.getByRole('table', { name: 'Day 1 schedule' })).toBeVisible();
  await expect(page.locator('.destination-type-cover')).toContainText('Granada');
  await expect(page.locator('.trip-cover img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved to account' })).toBeDisabled();
  const trips = await savedTrips(page);
  expect(trips[0].details.destination.country_code).toBe('ES');
  expect(trips[0].planning?.method).toBe('discovery');
  expect(trips[0].planning?.preferences.interests_text).toBe(text);
  expect(trips[0].planning?.preferences.day_style).toBe(style);
  await page.reload();
  await expect(page.locator('.destination-label')).toContainText('Spain');
  await expect(page.locator('.preview-table')).toContainText('Alhambra');
});

test('written destination and interests survive registration and refresh before generation', async ({
  page,
}) => {
  await fixture(page);
  await enter(page);
  await review(page);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Sign in', exact: true })
    .click();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
  await page.getByLabel('Your name').fill('Written planner check');
  await page.getByLabel('Email address').fill(`world-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('Written-planner-check-2026');
  if (await page.getByLabel('Confirm password').count())
    await page.getByLabel('Confirm password').fill('Written-planner-check-2026');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.locator('.answers-table')).toContainText(text);
  await page.reload();
  await expect(page.locator('.answers-table')).toContainText('Granada, Spain');
  await expect(page.locator('.answers-table')).toContainText(style);
});

test('an ambiguous destination stays written and focused instead of becoming a different city', async ({
  page,
}) => {
  await page.goto('/plan');
  await page.getByLabel('Destination city').fill('Granada');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('region and country');
  await expect(page.getByLabel('Destination city')).toHaveValue('Granada');
  await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2027-04-12');
});

test('failed destination or place discovery preserves answers and the previous itinerary', async ({
  page,
}) => {
  await fixture(page);
  await page.goto('/example');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Plan a trip', exact: true })
    .click();
  await page.getByLabel('Destination city').fill('Granada, Spain');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await page.getByLabel('Total trip budget').fill('400');
  await page.getByLabel('Your interests', { exact: true }).fill(text);
  await review(page);
  await page.route('**/api/planning/discover', (r) =>
    r.fulfill({
      status: 503,
      json: {
        error: { message: 'Place discovery could not connect. Your answers are unchanged.' },
      },
    }),
  );
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await page
    .getByRole('dialog', { name: 'Replace the open itinerary?' })
    .getByRole('button', { name: 'Build itinerary', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText('could not connect');
  await expect(page.locator('.answers-table')).toContainText(text);
  await page.getByRole('link', { name: 'Current trip', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Three days in Rome', exact: true }),
  ).toBeVisible();
});

test('written currencies and inclusive dates keep their real validation rules', async ({
  page,
}) => {
  await fixture(page);
  await page.goto('/plan');
  await page.getByLabel('Destination city').fill('Granada, Spain');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-14');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-12');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.getByRole('alert')).toContainText('end date');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-16');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  // The planner moves focus to each new step heading; type once that has happened.
  await expect(
    page.getByRole('heading', { name: 'What would you like to experience?' }),
  ).toBeFocused();
  await page.getByLabel('Currency', { exact: true }).fill('JPY');
  await page.getByLabel('Total trip budget').fill('1.25');
  await page.getByLabel('Your interests', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Next: Your days', exact: false }).click();
  await expect(page.getByRole('alert')).toContainText('whole number');
  await page.getByLabel('Total trip budget').fill('10000');
  await page.getByRole('button', { name: 'Next: Your days', exact: false }).click();
  await expect(page.getByLabel('Earliest activity')).toBeVisible();
});

test('legacy intake links lead to the same free-writing planner', async ({ page }) => {
  for (const path of ['/trips/new', '/trips/review', '/trips/preferences']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.getByLabel('Destination city')).toHaveAttribute(
      'placeholder',
      /city or town/,
    );
    await expect(page.getByRole('combobox')).toHaveCount(0);
  }
});

for (const width of [375, 1440])
  test(`written destination, long interests, review and result fit at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 950 });
    await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
    await fixture(page);
    await enter(page);
    const long = text + ' ' + 'ceramics-and-photography '.repeat(20);
    await page.getByLabel('Your interests', { exact: true }).fill(long);
    await review(page);
    async function check(label: string) {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        label,
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
        label,
      ).toEqual([]);
      await page.screenshot({ path: `test-results/written-${label}-${width}.png`, fullPage: true });
    }
    await check('review');
    await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
    await expect(page.locator('.preview-table')).toBeVisible();
    await check('result');
  });

test('a worldwide trip sends the written arrival airport to flight search', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/flights/status', (r) => r.fulfill({ json: { available: true } }));
  let submitted: Record<string, unknown> | undefined;
  await page.route('**/api/flights/search', (r) => {
    submitted = r.request().postDataJSON();
    return r.fulfill({
      json: { source: 'Duffel', live: true, checked_at: new Date().toISOString(), offers: [] },
    });
  });
  await enter(page);
  await review(page);
  await page.getByRole('button', { name: 'Build itinerary', exact: false }).click();
  await expect(page.getByRole('table', { name: 'Day 1 schedule' })).toBeVisible();
  await page.getByRole('link', { name: 'Flights', exact: true }).click();
  await page.getByLabel('Arriving at').fill('grx');
  await page.getByLabel('Flying from').fill('bey');
  await page.getByRole('button', { name: 'Find flights', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No offers found' })).toBeVisible();
  expect(submitted?.destination_code).toBe('GRX');
  expect(submitted?.origin).toBe('BEY');
  expect((submitted?.details as typeof world.details).destination.city_name).toBe('Granada');
});

test('where you travel from is required before the next step, starting from Home', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Start planning' }).first().click();
  await page.getByLabel('Destination city').fill('Beirut');
  await page.getByLabel('Travelling from').fill('Tripoli, Lebanon');
  await expect(page.getByLabel('Travelling from')).toHaveValue('Tripoli, Lebanon');
  await page.getByLabel('Travelling from').fill('');
  await page.getByLabel('Start date', { exact: true }).fill('2027-04-12');
  await page.getByLabel('End date', { exact: true }).fill('2027-04-14');
  await page.getByRole('button', { name: 'Next: Budget & interests', exact: false }).click();
  await expect(page.locator('#origin-error')).toHaveText('Tell us where you’re travelling from.');
  await expect(page.getByLabel('Travelling from')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Total trip budget')).toHaveCount(0);
});
