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

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * One city's part of the trip, shaped like a whole trip: its destination, its days, its hotel,
 * and its check-in to check-out dates (the move to the next city is the check-out day).
 */
export function cityPlan(plan: Plan, index: number): { plan: Plan; firstDay: number } {
  const cities = tripCities(plan);
  const firstDay = cities.slice(0, index).reduce((n, c) => n + c.days, 0);
  const city = cities[index];
  const last = index === cities.length - 1;
  const days = plan.days.slice(firstDay, last ? undefined : firstDay + city.days);
  if (cities.length < 2) return { plan, firstDay: 0 };
  return {
    firstDay,
    plan: {
      ...plan,
      details: {
        ...plan.details,
        destination: city.destination,
        start_date: days[0]?.day_date ?? plan.details.start_date,
        end_date: last
          ? plan.details.end_date
          : addDays(plan.details.start_date, firstDay + city.days),
      },
      days,
      planning: plan.planning
        ? {
            ...plan.planning,
            preferences: { ...plan.planning.preferences, stay: city.stay, cities: [] },
          }
        : plan.planning,
    },
  };
}

/** "Granada → Seville" for a trip through several cities, else the city's name. */
export function routeName(plan: Plan) {
  return tripCities(plan)
    .map((c) => c.destination.city_name)
    .join(' → ');
}
