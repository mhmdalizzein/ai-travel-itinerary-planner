import { test, expect } from '@playwright/test';
import { createRomePlan, romeDetails } from '../../frontend/src/demo/rome';
import {
  createEmptyPlan,
  estimate,
  allActivities,
  planText,
} from '../../frontend/src/planner/model';
import { isPlan, parseBackup } from '../../frontend/src/planner/storage';

test('original Rome and manual drafts share a valid, round-trippable plan contract', () => {
  const sample = createRomePlan();
  expect(isPlan(sample)).toBe(true);
  const draft = createEmptyPlan(romeDetails());
  expect(isPlan(draft)).toBe(true);
  expect(draft.days).toHaveLength(3);
  expect(draft.days.every((d) => d.activities.length === 0)).toBe(true);
  expect(isPlan(JSON.parse(JSON.stringify(draft)))).toBe(true);
  expect(
    parseBackup(JSON.stringify({ format: 'itinerary-backup', version: 1, trips: [sample, draft] })),
  ).toHaveLength(2);
});
test('storage validation rejects duplicate identities, mismatched dates and duplicate category rows', () => {
  const p = createRomePlan();
  const duplicate = structuredClone(p);
  duplicate.days[1].activities[0].activity_id = duplicate.days[0].activities[0].activity_id;
  expect(isPlan(duplicate)).toBe(false);
  const dates = structuredClone(p);
  dates.days[1].day_date = dates.days[0].day_date;
  expect(isPlan(dates)).toBe(false);
  const costs = structuredClone(p);
  costs.days[0].activities[0].costs.push(costs.days[0].activities[0].costs[0]);
  expect(isPlan(costs)).toBe(false);
  expect(() => parseBackup('{"format":"other","trips":[]}')).toThrow();
});
test('places support unknown coordinate pairs but reject half a point and out-of-range coordinates', () => {
  const p = createRomePlan();
  p.days[0].activities[0].place = { name: 'A place', latitude: null, longitude: null };
  expect(isPlan(p)).toBe(true);
  p.days[0].activities[0].place.latitude = 10;
  expect(isPlan(p)).toBe(false);
  p.days[0].activities[0].place.longitude = 190;
  expect(isPlan(p)).toBe(false);
  p.days[0].activities[0].place.longitude = 20;
  expect(isPlan(p)).toBe(true);
});
test('manual day dates cross month boundaries and respect the inclusive date count', () => {
  const d = { ...romeDetails(), start_date: '2028-02-28', end_date: '2028-03-01' };
  expect(createEmptyPlan(d).days.map((day) => day.day_date)).toEqual([
    '2028-02-28',
    '2028-02-29',
    '2028-03-01',
  ]);
  const malformed = createEmptyPlan(d);
  malformed.details.day_count = 2;
  expect(isPlan(malformed)).toBe(false);
});
test('download text retains dates, stops, costs and unknown prices without markup', () => {
  const p = createRomePlan();
  p.days[0].activities[0].costs[0].estimated_amount = null;
  const output = planText(p);
  expect(output).toContain('DAY 1 · 2027-04-12');
  expect(output).toContain('Museum visit');
  expect(output).toContain('Activities: Unknown');
  expect(output).not.toContain('<html');
  expect(estimate(allActivities(p)).unknown).toBe(1);
});
