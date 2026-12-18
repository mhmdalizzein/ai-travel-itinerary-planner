import type { Plan } from './model';
import type { Stay } from './curated';
import type { Destination } from '../trips';

export type DayCity = { destination: Destination; stay?: Stay; index: number };

/** The cities of a trip in order, each with its days and hotel; one entry for a one-city trip. */
export function tripCities(plan: Plan): (DayCity & { days: number })[] {
  const prefs = plan.planning?.preferences;
  const more = prefs?.cities ?? [];
  const first = Math.max(1, plan.days.length - more.reduce((n, c) => n + c.days, 0));
  return [
    { destination: plan.details.destination, stay: prefs?.stay, index: 0, days: first },
    ...more.map((c, i) => ({
      destination: c.destination,
      stay: c.stay,
      index: i + 1,
      days: c.days,
    })),
  ];
}

/** Which city (and hotel) a day of the trip is spent in. */
export function cityOfDay(plan: Plan, day: number): DayCity {
  const cities = tripCities(plan);
  let end = 0;
  for (const city of cities) {
    end += city.days;
    if (day < end) return city;
  }
  return cities[cities.length - 1];
}
