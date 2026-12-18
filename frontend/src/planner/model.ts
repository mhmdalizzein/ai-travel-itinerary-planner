import { normalizeBudget, type ReviewedTrip } from '../trips';
import type { PlanningInfo } from './curated';
import { cityOfDay, routeName, tripCities } from './cities';

export type Category = 'activity' | 'food' | 'local_travel';
export type Cost = { category: Category; estimated_amount: string | null; estimate_source: string };
export type Activity = {
  activity_id: string;
  place_id: number | null;
  sequence_no: number;
  title: string;
  start_time: string;
  end_time: string;
  travel_minutes_before: number | null;
  origin: 'ai' | 'user';
  notes: string;
  place: { name: string; latitude: number | null; longitude: number | null } | null;
  costs: Cost[];
};
export type PlanDay = { day_date: string; day_title: string; activities: Activity[] };
export type Plan = {
  planning?: PlanningInfo;
  id: string;
  title: string;
  details: ReviewedTrip;
  days: PlanDay[];
  saved_at?: string;
  version?: number;
  source?: 'sample' | 'manual';
};

export const categoryNames: Record<Category, string> = {
  activity: 'Activities',
  food: 'Food',
  local_travel: 'Local travel',
};
export function isSample(plan: Plan) {
  return plan.source === 'sample' || (!plan.source && plan.id.startsWith('demo-'));
}
export function unplannedDays(plan: Plan) {
  return plan.days.filter((day) => !day.activities.length).length;
}
export function createEmptyPlan(details: ReviewedTrip): Plan {
  return {
    id: `trip-${crypto.randomUUID()}`,
    source: 'manual',
    title: `${details.destination.city_name} trip`,
    details: structuredClone(details),
    days: Array.from({ length: details.day_count }, (_, index) => {
      const date = new Date(`${details.start_date}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + index);
      return {
        day_date: date.toISOString().slice(0, 10),
        day_title: `Day ${index + 1}`,
        activities: [],
      };
    }),
  };
}

export function durationLabel(value: number) {
  const hours = Math.floor(value / 60),
    rest = value % 60;
  return [hours ? `${hours}h` : '', rest ? `${rest}m` : ''].filter(Boolean).join(' ') || '0m';
}
export function coordinates(
  place: Activity['place'],
): place is { name: string; latitude: number; longitude: number } {
  return (
    !!place &&
    typeof place.latitude === 'number' &&
    typeof place.longitude === 'number' &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    Math.abs(place.latitude) <= 90 &&
    Math.abs(place.longitude) <= 180
  );
}

export function planText(plan: Plan): string {
  const currency = plan.details.currency_code;
  const total = estimate(allActivities(plan));
  return [
    plan.title,
    `${routeName(plan)} · ${plan.details.start_date} to ${plan.details.end_date}`,
    `Budget: ${money(cents(plan.details.budget_amount), currency)}`,
    `Known costs: ${money(total.known, currency)}${total.unknown ? ` (${total.unknown} estimates still missing)` : ''}`,
    isSample(plan)
      ? 'Example itinerary. Check current prices, access and opening hours.'
      : 'Your itinerary. Check prices, travel times and opening hours before travelling.',
    ...plan.days.flatMap((day, index) => [
      '',
      `DAY ${index + 1} · ${day.day_date} · ${tripCities(plan).length > 1 ? `${cityOfDay(plan, index).destination.city_name} · ` : ''}${day.day_title}`,
      ...day.activities.flatMap((activity, position) => [
        `${position + 1}. ${activity.start_time}–${activity.end_time}  ${activity.title}`,
        ...(activity.place ? [`   ${activity.place.name}`] : []),
        ...activity.costs.map(
          (cost) =>
            `   ${categoryNames[cost.category]}: ${cost.estimated_amount === null ? 'Unknown' : money(cents(cost.estimated_amount), currency)}`,
        ),
        ...(activity.notes ? [`   ${activity.notes}`] : []),
      ]),
      ...(day.activities.length ? [] : ['No stops added yet.']),
    ]),
  ].join('\n');
}

export function cents(value: string): number {
  const normalized = normalizeBudget(value);
  if (normalized === null)
    throw new Error('Enter a valid nonnegative amount with up to two decimal places.');
  const [whole, fraction] = normalized.split('.');
  return Number(whole) * 100 + Number(fraction);
}
export function decimal(value: number): string {
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}
export function money(value: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
  }).format(value / 100);
}
export function estimate(activities: Activity[], category?: Category) {
  let known = 0;
  let unknown = 0;
  for (const activity of activities)
    for (const cost of activity.costs) {
      if (category && cost.category !== category) continue;
      if (cost.estimated_amount === null) unknown++;
      else known += cents(cost.estimated_amount);
    }
  return { known, unknown };
}
export function allActivities(plan: Plan) {
  return plan.days.flatMap((day) => day.activities);
}
/** What a change does to the known costs, and where that leaves the budget. */
export function budgetChange(before: Plan, after: Plan) {
  const was = estimate(allActivities(before));
  const now = estimate(allActivities(after));
  const budget = cents(after.details.budget_amount);
  return {
    delta: now.known - was.known,
    over: now.known - budget,
    left: budget - now.known,
    budget,
    newUnknown: Math.max(0, now.unknown - was.unknown),
    currency: after.details.currency_code,
  };
}
/** The day (1-based) with the highest known costs, leaving out `except`; null if none costs. */
export function priciestDay(plan: Plan, except?: number) {
  let best: number | null = null;
  let most = 0;
  plan.days.forEach((day, index) => {
    if (index + 1 === except) return;
    const known = estimate(day.activities).known;
    if (known > most) {
      most = known;
      best = index + 1;
    }
  });
  return best;
}
export function minutes(value: string): number {
  if (!/^\d{2}:\d{2}$/.test(value)) throw new Error('Enter a valid time.');
  const [hours, mins] = value.split(':').map(Number);
  if (hours > 23 || mins > 59) throw new Error('Times must stay within the same day.');
  return hours * 60 + mins;
}
export function clock(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
export function scheduleError(activities: Activity[]): string | null {
  if (!activities.length) return 'Keep at least one activity in each day.';
  let previous: Activity | undefined;
  for (const activity of activities) {
    const start = minutes(activity.start_time),
      end = minutes(activity.end_time);
    if (end <= start) return 'Each activity needs an end time after its start time.';
    if (previous) {
      const gap = start - minutes(previous.end_time);
      if (gap < 0) return `${activity.title} overlaps ${previous.title}. Adjust the times first.`;
      if (activity.travel_minutes_before !== null && gap < activity.travel_minutes_before)
        return `Leave at least ${activity.travel_minutes_before} minutes to reach ${activity.title}.`;
    }
    previous = activity;
  }
  return null;
}
export function moveActivity(day: PlanDay, index: number, direction: -1 | 1): Activity[] {
  const next = structuredClone(day.activities);
  const target = index + direction;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  let at = Math.min(...day.activities.map((activity) => minutes(activity.start_time)));
  return next.map((activity, position) => {
    if (position > 0) {
      if (activity.travel_minutes_before === null)
        throw new Error('Add a travel time before reordering this day.');
      at += activity.travel_minutes_before;
    }
    const duration = minutes(activity.end_time) - minutes(activity.start_time);
    if (at + duration > 1439) throw new Error('These activities no longer fit in one day.');
    const updated = {
      ...activity,
      sequence_no: position + 1,
      start_time: clock(at),
      end_time: clock(at + duration),
    };
    at += duration;
    return updated;
  });
}
