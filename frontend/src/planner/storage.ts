import type { PlanningPreferences } from './curated';
import type { Plan } from './model';
import { scheduleError } from './model';
import { dayCount, normalizeBudget, type ReviewedTrip, type TripInput } from '../trips';
import catalog from '../demo/catalog.json';

export const workingPlanKey = 'itinerary.working.v1';
export const tripDraftKey = 'itinerary.details.v1';
const MAX_FILE_SIZE = 5_000_000;
const text = (value: unknown, max: number, required = true): value is string =>
  typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0);

export function isReviewedTrip(value: unknown): value is ReviewedTrip {
  if (!value || typeof value !== 'object') return false;
  const d = value as ReviewedTrip;
  const known = catalog.destinations.find(
    (c) => c.destination_id === d.destination?.destination_id,
  );
  if (
    known &&
    (known.city_name !== d.destination.city_name ||
      known.country_code !== d.destination.country_code ||
      known.timezone_name !== d.destination.timezone_name)
  )
    return false;
  return (
    !!d.destination &&
    Number.isInteger(d.destination.destination_id) &&
    d.destination.destination_id > 0 &&
    text(d.destination.city_name, 100) &&
    /^[A-Z]{2}$/.test(d.destination.country_code) &&
    text(d.destination.timezone_name, 100) &&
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
  if (plan.planning) {
    const p = plan.planning.preferences;
    if (
      !['curated', 'discovery', 'ai'].includes(plan.planning.method) ||
      !['estimated', 'checked'].includes(plan.planning.routes) ||
      !p ||
      ![2, 3].includes(p.pace) ||
      !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(p.start) ||
      !['walk', 'short'].includes(p.walking) ||
      !Array.isArray(p.focus) ||
      p.focus.length < 1 ||
      p.focus.length > 6 ||
      !p.focus.every((s) =>
        ['History', 'Art', 'Nature', 'Food', 'Walking', 'Architecture'].includes(s),
      ) ||
      !Array.isArray(p.avoid) ||
      p.avoid.length > 4 ||
      !p.avoid.every((s) =>
        ['Museums', 'Shopping', 'Hills and stairs', 'Busy landmarks'].includes(s),
      ) ||
      typeof p.exclude !== 'string' ||
      p.exclude.length > 1000 ||
      (p.resolved_exclusions !== undefined &&
        (!Array.isArray(p.resolved_exclusions) ||
          p.resolved_exclusions.length > 30 ||
          p.resolved_exclusions.some((t) => typeof t !== 'string' || !t.trim() || t.length > 100)))
    )
      return false;
  }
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
              (!catalog.currencies.some(
                (c) => c.code === plan.details.currency_code && c.minor_units === 0,
              ) ||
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

export function readWorkingPlan(userId: number): Plan | null {
  try {
    const raw = sessionStorage.getItem(`${workingPlanKey}.${userId}`);
    if (!raw || raw.length > MAX_FILE_SIZE) return null;
    const value: unknown = JSON.parse(raw);
    return isPlan(value) ? value : null;
  } catch {
    return null;
  }
}
export function keepWorkingPlan(plan: Plan | null, userId: number): boolean {
  try {
    if (plan) sessionStorage.setItem(`${workingPlanKey}.${userId}`, JSON.stringify(plan));
    else sessionStorage.removeItem(`${workingPlanKey}.${userId}`);
    return true;
  } catch {
    return false;
  }
}
export function readTripDraft(userId: number): {
  input: TripInput;
  preferences?: PlanningPreferences;
  reviewed: ReviewedTrip | null;
  planId: string | null;
} | null {
  try {
    const raw = sessionStorage.getItem(`${tripDraftKey}.${userId}`);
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
    for (const key of ['destination_text', 'interests_text'] as const)
      if (
        i[key] !== undefined &&
        (typeof i[key] !== 'string' || i[key]!.length > (key === 'interests_text' ? 1000 : 150))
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
      preferences: validPreferences(value.preferences) ? value.preferences : undefined,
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
  userId: number,
  preferences?: PlanningPreferences,
): boolean {
  try {
    sessionStorage.setItem(
      `${tripDraftKey}.${userId}`,
      JSON.stringify({ input, reviewed, planId, preferences }),
    );
    return true;
  } catch {
    return false;
  }
}
export function clearWorkingData(userId: number) {
  try {
    sessionStorage.removeItem(`${workingPlanKey}.${userId}`);
    sessionStorage.removeItem(`${tripDraftKey}.${userId}`);
  } catch {
    /* Memory-only mode. */
  }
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

function validPreferences(value: unknown): value is PlanningPreferences {
  if (!value || typeof value !== 'object') return false;
  const p = value as PlanningPreferences;
  if (
    p.stay !== undefined &&
    (!p.stay ||
      typeof p.stay.label !== 'string' ||
      !p.stay.label.trim() ||
      p.stay.label.length > 150 ||
      !Number.isFinite(p.stay.latitude) ||
      !Number.isFinite(p.stay.longitude) ||
      Math.abs(p.stay.latitude) > 90 ||
      Math.abs(p.stay.longitude) > 180)
  )
    return false;
  if (
    [p.interests_text, p.day_style].some(
      (s) => s !== undefined && (typeof s !== 'string' || s.length > 1000),
    )
  )
    return false;
  return (
    [2, 3].includes(p.pace) &&
    /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(p.start) &&
    ['walk', 'short'].includes(p.walking) &&
    Array.isArray(p.focus) &&
    p.focus.length <= 6 &&
    p.focus.every((x) =>
      ['History', 'Art', 'Nature', 'Food', 'Walking', 'Architecture'].includes(x),
    ) &&
    Array.isArray(p.avoid) &&
    p.avoid.length <= 4 &&
    p.avoid.every((x) =>
      ['Museums', 'Shopping', 'Hills and stairs', 'Busy landmarks'].includes(x),
    ) &&
    typeof p.exclude === 'string' &&
    p.exclude.length <= 1000
  );
}
