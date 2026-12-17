import { test, expect } from './fixtures';
import { quickJourney } from './helpers';
import AxeBuilder from '@axe-core/playwright';
import rome from '../../frontend/public/guides/rome-3.json';
import { countdown, today } from '../../frontend/src/planner/live';
import type { Plan } from '../../frontend/src/planner/model';

const minute = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

function onDates(start: string): Plan {
  const plan = structuredClone(rome.plan) as unknown as Plan;
  const shift = (iso: string, n: number) =>
    new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  plan.details = {
    ...plan.details,
    start_date: start,
    end_date: shift(start, plan.days.length - 1),
  };
  plan.days = plan.days.map((d, n) => ({ ...d, day_date: shift(start, n) }));
  return plan;
}

test('the trip clock knows what is on now, what is next and when to leave', () => {
  const plan = onDates('2027-05-10');
  // 10:00 in Rome (UTC+2 in May) on day 2.
  const state = today(plan, new Date('2027-05-11T08:00:00Z'));
  expect(state.phase).toBe('during');
  if (state.phase !== 'during') return;
  expect(state.dayNumber).toBe(2);
  expect(state.minute).toBe(600);
  const day = plan.days[1].activities;
  const next = day.find((a) => minute(a.start_time) > 600)!;
  expect(state.next?.activity_id).toBe(next.activity_id);
  expect(state.leaveBy).toBe(minute(next.start_time) - (next.travel_minutes_before ?? 0) - 5);
  expect(state.stops.filter((s) => s.state === 'next')).toHaveLength(1);
  for (const s of state.stops.filter((s) => s.state === 'done'))
    expect(minute(s.activity.end_time)).toBeLessThanOrEqual(600);

  expect(today(plan, new Date('2027-05-01T08:00:00Z'))).toEqual({ phase: 'before', daysToGo: 9 });
  expect(today(plan, new Date('2027-06-01T08:00:00Z'))).toEqual({ phase: 'after' });
  // Late evening in Rome is still the same trip day, even though it is past midnight in Tokyo.
  const late = today(plan, new Date('2027-05-10T21:30:00Z'));
  expect(late.phase === 'during' && late.dayNumber).toBe(1);

  expect(countdown(600, 625)).toBe('in 25 min');
  expect(countdown(600, 670)).toBe('in 1 h 10 min');
  expect(countdown(600, 660)).toBe('in 1 h');
  expect(countdown(600, 590)).toBe('now');
});

test('during the trip a Today tab shows the next stop, when to leave and quick changes', async ({
  page,
}) => {
  await quickJourney(page);
  // Mid-morning in Rome on the first day of the trip.
  await page.clock.setFixedTime(new Date('2027-05-10T08:00:00Z'));
  await page.goto('/guides/rome-3');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('First day').fill('2027-05-10');
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page).toHaveURL(/\/itinerary$/);

  const tabs = page.getByRole('navigation', { name: 'Itinerary sections' });
  await tabs.getByRole('link', { name: 'Today' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole('heading', { name: /Today · day 1 of 3/ })).toBeVisible();
  await expect(page.getByText('10:00 local time')).toBeVisible();

  const next = rome.plan.days[0].activities.find((a) => minute(a.start_time) > 600)!;
  await expect(page.getByRole('heading', { level: 3, name: next.title })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /Leave in|Time to go/ })).toBeVisible();
  const way = page.getByRole('link', { name: /Directions from here/ });
  if (next.place)
    await expect(way).toHaveAttribute('href', /google\.com\/maps\/dir\/.*travelmode=walking/);
  const list = page.getByRole('list', { name: 'Today’s plan' }).getByRole('listitem');
  await expect(list).toHaveCount(rome.plan.days[0].activities.length);
  await expect(list.filter({ hasText: 'Next' })).toHaveCount(1);
  const results = await new AxeBuilder({ page })
    .include('.today-page')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);

  // A quick change opens the chat on today's day with the request written in.
  await page.getByRole('link', { name: 'I’m tired' }).click();
  await expect(page).toHaveURL(/\/itinerary\?day=1#trip-chat$/);
  await expect(page.locator('#trip-edit-request')).toHaveValue('I’m tired: make day 1 easier');
});

test('before the trip the Today tab is hidden and the page says when it starts', async ({
  page,
}) => {
  await quickJourney(page);
  await page.clock.setFixedTime(new Date('2027-05-01T08:00:00Z'));
  await page.goto('/guides/rome-3');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('First day').fill('2027-05-10');
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page).toHaveURL(/\/itinerary$/);
  const tabs = page.getByRole('navigation', { name: 'Itinerary sections' });
  await expect(tabs.getByRole('link', { name: 'Today' })).toHaveCount(0);
  await page.evaluate(() => {
    history.pushState({}, '', '/today');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByText('Your trip starts in 9 days.', { exact: false })).toBeVisible();
});

test('near you finds everyday needs close to the traveller, using their location once', async ({
  page,
  context,
}) => {
  await quickJourney(page);
  await page.clock.setFixedTime(new Date('2027-05-10T17:00:00Z')); // 19:00 in Rome
  await page.goto('/guides/rome-3');
  await page.getByLabel('Travelling from').fill('Beirut, Lebanon');
  await page.getByLabel('First day').fill('2027-05-10');
  await page.getByRole('button', { name: 'Use this trip' }).click();
  await expect(page).toHaveURL(/\/itinerary$/);

  // The server refuses anything but the listed kinds.
  const refused = await page.evaluate(async () => {
    const session = await (await fetch('/api/session')).json();
    const response = await fetch('/api/nearby', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrf_token },
      body: JSON.stringify({
        latitude: 41.9,
        longitude: 12.48,
        kind: 'casino',
        date: '2027-05-10',
        minute: 0,
      }),
    });
    return response.status;
  });
  expect(refused).toBe(422);

  // Map results come from the planning service; here they are fixed so no outside search runs.
  const sent: unknown[] = [];
  await page.route('**/api/nearby', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        source: 'OpenStreetMap',
        places: [
          {
            name: 'Farmacia Vicina',
            latitude: 41.899,
            longitude: 12.4769,
            distance_m: 45,
            walk_minutes: 1,
            open_now: true,
            hours: 'Mo-Sa 08:00-20:00',
            source: 'https://www.openstreetmap.org/node/2',
          },
          {
            name: 'Farmacia Chiusa',
            latitude: 41.9,
            longitude: 12.477,
            distance_m: 230,
            walk_minutes: 4,
            open_now: false,
            hours: 'Mo-Fr 09:00-13:00',
            source: null,
          },
        ],
      },
    });
  });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 41.8986, longitude: 12.4769 });

  await page
    .getByRole('navigation', { name: 'Itinerary sections' })
    .getByRole('link', { name: 'Today' })
    .click();
  const near = page.getByRole('region', { name: 'Near you' });
  await expect(near).toBeVisible();
  expect(sent).toHaveLength(0); // nothing is looked up until asked
  await near.getByRole('button', { name: 'Pharmacy' }).click();
  const list = near.getByRole('list', { name: 'Closest pharmacy' }).getByRole('listitem');
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText('Farmacia Vicina');
  await expect(list.first()).toContainText('50 m · about 1 min walk · listed as open now');
  await expect(list.nth(1)).toContainText('listed as closed now');
  await expect(list.first().getByRole('link', { name: /Directions/ })).toHaveAttribute(
    'href',
    /google\.com\/maps\/dir\/.*destination=41\.899%2C12\.4769/,
  );
  expect(sent).toEqual([
    { latitude: 41.8986, longitude: 12.4769, kind: 'pharmacy', date: '2027-05-10', minute: 1140 },
  ]);
  await expect(near.getByRole('button', { name: 'Pharmacy' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const results = await new AxeBuilder({ page })
    .include('.near-me')
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
