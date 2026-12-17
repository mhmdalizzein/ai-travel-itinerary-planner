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
