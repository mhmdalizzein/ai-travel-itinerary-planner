import type { Plan } from './model';
import { scheduleError } from './model';
import { dayCount, normalizeBudget, type ReviewedTrip, type TripInput } from '../trips';
import catalog from '../demo/catalog.json';

export const guestTripsKey = 'itinerary.guest.trips.v1';
export const workingPlanKey = 'itinerary.guest.open.v1';
export const tripDraftKey = 'itinerary.guest.details.v1';
const MAX_FILE_SIZE = 5_000_000;
export const storageKey = (userId: number) =>
  userId === 0 ? guestTripsKey : `itinerary.demo.saved.v1.${userId}`;
const text = (value: unknown, max: number, required = true): value is string =>
  typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0);

export function isReviewedTrip(value: unknown): value is ReviewedTrip {
  if (!value || typeof value !== 'object') return false;
  const d = value as ReviewedTrip;
  return (
    !!d.destination &&
    catalog.destinations.some(
      (city) =>
        city.destination_id === d.destination.destination_id &&
        city.city_name === d.destination.city_name &&
        city.country_code === d.destination.country_code &&
        city.timezone_name === d.destination.timezone_name,
    ) &&
    typeof d.budget_amount === 'string' &&
    normalizeBudget(d.budget_amount) !== null &&
    catalog.currencies.some(
      (c) =>
        c.code === d.currency_code &&
        (c.minor_units !== 0 || normalizeBudget(d.budget_amount)!.endsWith('.00')),
    ) &&
    d.day_count === dayCount(d.start_date, d.end_date) &&
    Number.isInteger(d.day_count) &&
    d.day_count >= 1 &&
    d.day_count <= catalog.rules.max_days &&
    d.traveler_count === 1 &&
    Array.isArray(d.interests) &&
    d.interests.length > 0 &&
    new Set(d.interests.map((i) => i?.interest_id)).size === d.interests.length &&
    d.interests.every(
      (i) =>
        i &&
        catalog.interests.some(
          (known) => known.interest_id === i.interest_id && known.name === i.name,
        ),
    )
  );
}
function checkPlan(value: unknown): value is Plan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Plan;
  if (
    !text(plan.id, 150) ||
    !text(plan.title, 120) ||
    (plan.source !== undefined && !['manual', 'sample'].includes(plan.source)) ||
    !isReviewedTrip(plan.details) ||
    !Array.isArray(plan.days) ||
    plan.days.length !== plan.details.day_count ||
    (plan.saved_at !== undefined &&
      (typeof plan.saved_at !== 'string' || !Number.isFinite(Date.parse(plan.saved_at))))
  )
    return false;
  const ids = new Set<string>();
  return plan.days.every((day, index) => {
    const expected = new Date(`${plan.details.start_date}T00:00:00Z`);
    expected.setUTCDate(expected.getUTCDate() + index);
    if (
      !day ||
      !text(day.day_title, 120) ||
      day.day_date !== expected.toISOString().slice(0, 10) ||
      !Array.isArray(day.activities) ||
      day.activities.length > 100 ||
      (!day.activities.length && plan.source !== 'manual')
    )
      return false;
    return (
      day.activities.every((a, position) => {
        if (
          !a ||
          !text(a.activity_id, 150) ||
          ids.has(a.activity_id) ||
          a.sequence_no !== position + 1 ||
          !text(a.title, 150) ||
          !text(a.notes, 10000, false) ||
          !['ai', 'user'].includes(a.origin) ||
          !Array.isArray(a.costs) ||
          !a.costs.length ||
          a.costs.length > 3
        )
          return false;
        ids.add(a.activity_id);
        if (a.place_id !== null && (!Number.isInteger(a.place_id) || a.place_id <= 0)) return false;
        if (a.place) {
          const p = a.place;
          const absent = p.latitude === null && p.longitude === null;
          const located =
            typeof p.latitude === 'number' &&
            typeof p.longitude === 'number' &&
            Number.isFinite(p.latitude) &&
            Number.isFinite(p.longitude) &&
            Math.abs(p.latitude) <= 90 &&
            Math.abs(p.longitude) <= 180;
          if (!text(p.name, 150) || (!absent && !located)) return false;
        }
        if (
          a.travel_minutes_before !== null &&
          (!Number.isInteger(a.travel_minutes_before) ||
            a.travel_minutes_before < 0 ||
            a.travel_minutes_before > 1440)
        )
          return false;
        const categories = new Set<string>();
        return a.costs.every((c) => {
          if (
            !c ||
            !['activity', 'food', 'local_travel'].includes(c.category) ||
            categories.has(c.category) ||
            !text(c.estimate_source, 200)
          )
            return false;
          categories.add(c.category);
          return (
            c.estimated_amount === null ||
            (typeof c.estimated_amount === 'string' &&
              normalizeBudget(c.estimated_amount) !== null &&
              (plan.details.currency_code !== 'JPY' ||
                normalizeBudget(c.estimated_amount)!.endsWith('.00')))
          );
        });
      }) &&
      (!day.activities.length || scheduleError(day.activities) === null)
    );
  });
}
export function isPlan(value: unknown): value is Plan {
  try {
    return checkPlan(value);
  } catch {
    return false;
  }
}

export function readSavedState(userId: number): { plans: Plan[]; error: string } {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { plans: [], error: '' };
    if (raw.length > MAX_FILE_SIZE) throw new Error();
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.length > 100) throw new Error();
    const unique = new Set<string>();
    const plans = value.filter((p) => isPlan(p) && !unique.has(p.id) && !!unique.add(p.id));
    return {
      plans,
      error:
        plans.length === value.length
          ? ''
          : 'Some saved trips could not be read. Your original browser data has been kept. You can download it or repair the saved list in Browser storage.',
    };
  } catch (error) {
    return {
      plans: [],
      error:
        error instanceof DOMException
          ? 'Browser storage is unavailable. Your open trip still works, but saved trips cannot be read.'
          : 'Your saved trips could not be read. Your browser data has been kept. Open Browser storage to download or reset it.',
    };
  }
}
export function savedPlans(userId: number) {
  return readSavedState(userId).plans;
}
export function writeSavedPlans(userId: number, plans: Plan[], repair = false) {
  if (plans.length > 100 || !plans.every(isPlan))
    throw new Error('These trip details could not be saved. Your open trip has been kept.');
  if (!repair && readSavedState(userId).error)
    throw new Error(
      'Saved data needs attention first. Open Browser storage to recover it; your open plan has been kept.',
    );
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(plans));
  } catch {
    throw new Error('This browser could not save the trip. Your open plan is still available.');
  }
}
export async function withStorageLock<T>(userId: number, action: () => T): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks)
    return navigator.locks.request(storageKey(userId), action);
  return action();
}
export function readWorkingPlan(): Plan | null {
  try {
    const raw = sessionStorage.getItem(workingPlanKey);
    if (!raw || raw.length > MAX_FILE_SIZE) return null;
    const value: unknown = JSON.parse(raw);
    return isPlan(value) ? value : null;
  } catch {
    return null;
  }
}
export function keepWorkingPlan(plan: Plan | null): boolean {
  try {
    if (plan) sessionStorage.setItem(workingPlanKey, JSON.stringify(plan));
    else sessionStorage.removeItem(workingPlanKey);
    return true;
  } catch {
    return false;
  }
}
export function readTripDraft(): {
  input: TripInput;
  reviewed: ReviewedTrip | null;
  planId: string | null;
} | null {
  try {
    const raw = sessionStorage.getItem(tripDraftKey);
    if (!raw || raw.length > 50000) return null;
    const value = JSON.parse(raw),
      i = value?.input as TripInput;
    if (
      !i ||
      !['destination_id', 'start_date', 'end_date', 'budget_amount', 'currency_code'].every(
        (key) =>
          typeof i[key as keyof TripInput] === 'string' &&
          (i[key as keyof TripInput] as string).length <= 100,
      ) ||
      !Array.isArray(i.interest_ids) ||
      i.interest_ids.length > 30 ||
      !i.interest_ids.every(Number.isInteger)
    )
      return null;
    const d = value.reviewed;
    const reviewed =
      isReviewedTrip(d) &&
      String(d.destination.destination_id) === i.destination_id &&
      d.start_date === i.start_date &&
      d.end_date === i.end_date &&
      d.currency_code === i.currency_code &&
      d.budget_amount === normalizeBudget(i.budget_amount) &&
      d.interests.length === i.interest_ids.length &&
      d.interests.every((j) => i.interest_ids.includes(j.interest_id))
        ? d
        : null;
    return {
      input: i,
      reviewed,
      planId:
        reviewed && typeof value.planId === 'string' && value.planId.length <= 150
          ? value.planId
          : null,
    };
  } catch {
    return null;
  }
}
export function keepTripDraft(
  input: TripInput,
  reviewed: ReviewedTrip | null,
  planId: string | null,
): boolean {
  try {
    sessionStorage.setItem(tripDraftKey, JSON.stringify({ input, reviewed, planId }));
    return true;
  } catch {
    return false;
  }
}
export function clearGuestWork() {
  try {
    sessionStorage.removeItem(workingPlanKey);
    sessionStorage.removeItem(tripDraftKey);
  } catch {
    /* Memory-only mode. */
  }
}
export function rawSavedData(userId: number) {
  return localStorage.getItem(storageKey(userId)) ?? '[]';
}
export function parseBackup(raw: string): Plan[] {
  if (raw.length > MAX_FILE_SIZE) throw new Error('Choose a backup smaller than 5 MB.');
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('This file is not a readable trip backup.');
  }
  if (
    data?.format !== 'itinerary-backup' ||
    data.version !== 1 ||
    !Array.isArray(data.trips) ||
    data.trips.length > 100 ||
    !data.trips.every(isPlan)
  )
    throw new Error('This file contains trip details we could not read. Nothing was imported.');
  return data.trips;
}
