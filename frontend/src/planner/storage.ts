import type { Plan } from './model';
import { minutes } from './model';
import { normalizeBudget, parseDate } from '../trips';
import catalog from '../demo/catalog.json';
function checkPlan(value: unknown): value is Plan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Plan;
  if (
    typeof plan.id !== 'string' ||
    typeof plan.title !== 'string' ||
    !plan.details ||
    !Array.isArray(plan.days) ||
    !plan.days.length ||
    plan.days.length > 30
  )
    return false;
  const details = plan.details;
  if (
    !details.destination ||
    typeof details.destination.city_name !== 'string' ||
    typeof details.destination.country_code !== 'string' ||
    typeof details.budget_amount !== 'string' ||
    normalizeBudget(details.budget_amount) === null ||
    !catalog.currencies.some((currency) => currency.code === details.currency_code) ||
    parseDate(details.start_date) === null ||
    parseDate(details.end_date) === null
  )
    return false;
  return plan.days.every(
    (day) =>
      day &&
      typeof day.day_title === 'string' &&
      parseDate(day.day_date) !== null &&
      Array.isArray(day.activities) &&
      day.activities.length > 0 &&
      day.activities.every((activity) => {
        if (
          !activity ||
          typeof activity.activity_id !== 'string' ||
          typeof activity.title !== 'string' ||
          typeof activity.notes !== 'string' ||
          !/^\d{2}:\d{2}$/.test(activity.start_time) ||
          !/^\d{2}:\d{2}$/.test(activity.end_time) ||
          !Array.isArray(activity.costs)
        )
          return false;
        if (
          activity.place &&
          (typeof activity.place.name !== 'string' ||
            !Number.isFinite(activity.place.latitude) ||
            !Number.isFinite(activity.place.longitude))
        )
          return false;
        if (minutes(activity.end_time) <= minutes(activity.start_time)) return false;
        if (
          activity.travel_minutes_before !== null &&
          (!Number.isInteger(activity.travel_minutes_before) ||
            activity.travel_minutes_before < 0 ||
            activity.travel_minutes_before > 1440)
        )
          return false;
        return activity.costs.every(
          (cost) =>
            cost &&
            ['activity', 'food', 'local_travel'].includes(cost.category) &&
            (cost.estimated_amount === null ||
              (typeof cost.estimated_amount === 'string' &&
                normalizeBudget(cost.estimated_amount) !== null)),
        );
      }),
  );
}
function isPlan(value: unknown): value is Plan {
  try {
    return checkPlan(value);
  } catch {
    return false;
  }
}
// Zero identifies this browser's guest space, never a server account or owner.
export const guestTripsKey = 'itinerary.guest.trips.v1';
const key = (userId: number) =>
  userId === 0 ? guestTripsKey : `itinerary.demo.saved.v1.${userId}`;
export function savedPlans(userId: number): Plan[] {
  try {
    const value = JSON.parse(localStorage.getItem(key(userId)) ?? '[]');
    return Array.isArray(value) ? value.filter(isPlan) : [];
  } catch {
    return [];
  }
}
export function writeSavedPlans(userId: number, plans: Plan[]): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(plans));
  } catch {
    throw new Error('This browser could not save the trip. Your open plan is still available.');
  }
}
