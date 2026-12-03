import { normalizeBudget, type ReviewedTrip } from '../trips';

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
  place: { name: string; latitude: number; longitude: number } | null;
  costs: Cost[];
};
export type PlanDay = { day_date: string; day_title: string; activities: Activity[] };
export type Plan = {
  id: string;
  title: string;
  details: ReviewedTrip;
  days: PlanDay[];
  saved_at?: string;
};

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
export function money(value: number, currency = 'EUR'): string {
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
