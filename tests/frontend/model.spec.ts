import { test, expect } from '@playwright/test';
import { createRomePlan, romeDetails } from '../../frontend/src/demo/rome';
import {
  allActivities,
  cents,
  estimate,
  moveActivity,
  scheduleError,
} from '../../frontend/src/planner/model';
import catalog from '../../frontend/src/demo/catalog.json';

test('approved Rome fixture has the exact original daily and category estimates', () => {
  const plan = createRomePlan();
  expect(plan.days.map((day) => estimate(day.activities).known)).toEqual([5500, 6000, 5000]);
  expect(estimate(allActivities(plan))).toEqual({ known: 16500, unknown: 0 });
  expect(estimate(allActivities(plan), 'activity').known).toBe(6200);
  expect(estimate(allActivities(plan), 'food').known).toBe(8800);
  expect(estimate(allActivities(plan), 'local_travel').known).toBe(1500);
  expect(plan.days.every((day) => scheduleError(day.activities) === null)).toBe(true);
  expect(catalog.destinations.find((city) => city.city_name === 'Rome')?.destination_id).toBe(6);
});
test('missing estimates are separate from zero-priced components', () => {
  const plan = createRomePlan();
  plan.days[0].activities[0].costs[0].estimated_amount = null;
  expect(estimate(allActivities(plan))).toEqual({ known: 14700, unknown: 1 });
  expect(cents('0')).toBe(0);
  expect(cents('0.10') + cents('0.20')).toBe(30);
  expect(() => cents('-1')).toThrow();
});
test('reordering keeps valid times, duration, and travel gaps', () => {
  const day = createRomePlan().days[0];
  const moved = moveActivity(day, 1, -1);
  expect(moved[0].title).toBe('Lunch');
  expect(moved[0].start_time).toBe('09:00');
  expect(scheduleError(moved)).toBeNull();
  expect(day.activities[0].title).toBe('Museum visit');
  moved[0].travel_minutes_before = null;
  expect(() => moveActivity({ ...day, activities: moved }, 0, 1)).toThrow();
});
test('schedule conflicts, empty days, and insufficient travel gaps are rejected', () => {
  const activities = createRomePlan().days[0].activities;
  activities[1].start_time = '10:00';
  expect(scheduleError(activities)).toContain('overlaps');
  activities[1].start_time = '10:35';
  expect(scheduleError(activities)).toContain('20 minutes');
  expect(scheduleError([])).toContain('at least one');
});
test('template dates shift across month boundaries without changing day count', () => {
  const details = { ...romeDetails(), start_date: '2028-02-28', end_date: '2028-03-01' };
  expect(createRomePlan(details).days.map((day) => day.day_date)).toEqual([
    '2028-02-28',
    '2028-02-29',
    '2028-03-01',
  ]);
  expect(() => createRomePlan({ ...details, currency_code: 'USD' })).toThrow();
});
