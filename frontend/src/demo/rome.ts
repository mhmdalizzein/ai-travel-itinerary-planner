import catalog from './catalog.json';
import days from './rome.json';
import type { ReviewedTrip, TripInput } from '../trips';
import type { Plan, PlanDay } from '../planner/model';

export function romeDetails(): ReviewedTrip {
  return {
    destination: catalog.destinations.find((city) => city.city_name === 'Rome')!,
    start_date: '2027-04-12',
    end_date: '2027-04-14',
    day_count: 3,
    budget_amount: '200.00',
    currency_code: 'EUR',
    interests: catalog.interests.filter((interest) =>
      ['History', 'Food', 'Walking'].includes(interest.name),
    ),
    traveler_count: 1,
  };
}
export function detailsInput(details: ReviewedTrip): TripInput {
  return {
    destination_id: String(details.destination.destination_id),
    start_date: details.start_date,
    end_date: details.end_date,
    budget_amount: details.budget_amount,
    currency_code: details.currency_code,
    interest_ids: details.interests.map((interest) => interest.interest_id),
  };
}
export function canUseRome(details: ReviewedTrip): boolean {
  return (
    details.destination.city_name === 'Rome' &&
    details.destination.country_code === 'IT' &&
    details.currency_code === 'EUR' &&
    details.day_count === 3
  );
}
export function createRomePlan(details = romeDetails()): Plan {
  if (!canUseRome(details))
    throw new Error('The preview itinerary is the three-day Rome example in EUR.');
  const copy = structuredClone(days) as PlanDay[];
  copy.forEach((day, index) => {
    const date = new Date(`${details.start_date}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    day.day_date = date.toISOString().slice(0, 10);
  });
  return {
    id: `demo-${crypto.randomUUID()}`,
    source: 'sample',
    title: 'Three days in Rome',
    details: structuredClone(details),
    days: copy,
  };
}
