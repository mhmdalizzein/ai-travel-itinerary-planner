import { test, expect } from './fixtures';
import { budgetGuide } from '../../frontend/src/trip-budget';
import { dayCount, validateTrip } from '../../frontend/src/trips';
import { detailsInput, romeDetails } from '../../frontend/src/demo/rome';
import catalog from '../../frontend/src/demo/catalog.json';

test('budget guides round display amounts without accepting invalid values', () => {
  expect(budgetGuide('200.50', { code: 'EUR', minor_units: 2 }, 3)).toEqual({
    total: expect.stringMatching(/EUR\s+200\.50/),
    daily: expect.stringMatching(/EUR\s+66\.83/),
  });
  expect(budgetGuide('20000', { code: 'JPY', minor_units: 0 }, 3)?.daily).toMatch(/JPY\s+6,667/);
  expect(budgetGuide('0', { code: 'EUR' }, 1)?.daily).toMatch(/EUR\s+0\.00/);
  expect(budgetGuide('200.50', { code: 'JPY' }, 3)).toBeNull();
  expect(budgetGuide('-1', { code: 'EUR' }, 3)).toBeNull();
  expect(budgetGuide('1e3', { code: 'EUR' }, 3)).toBeNull();
  expect(budgetGuide('100000000', { code: 'EUR' }, 3)).toBeNull();
  expect(budgetGuide('200', { code: 'EUR' }, null)?.daily).toBeNull();
});

test('trip calendar validation stays exact across leap years, DST, and the 30-day limit', () => {
  expect(dayCount('2028-02-28', '2028-03-01')).toBe(3);
  expect(dayCount('2027-03-27', '2027-03-29')).toBe(3);
  expect(dayCount('2027-02-29', '2027-03-01')).toBeNull();
  expect(dayCount('2027-04-14', '2027-04-12')).toBeNull();
  const input = detailsInput(romeDetails());
  expect(validateTrip({ ...input, end_date: '2027-05-11' }, catalog)).toEqual({});
  expect(validateTrip({ ...input, end_date: '2027-05-12' }, catalog).end_date).toContain('30 days');
});
