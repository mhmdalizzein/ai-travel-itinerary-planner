import catalog from '../../../database/curated-places.json';
import { createEmptyPlan, clock, minutes, type Plan, type Activity } from './model';
import type { Destination, ReviewedTrip } from '../trips';

export type Stay = { label: string; latitude: number; longitude: number; source_url?: string };
export type PlanningPreferences = {
  focus: string[];
  pace: 2 | 3;
  start: string;
  walking: 'walk' | 'short';
  avoid: string[];
  exclude: string;
  interests_text?: string;
  day_style?: string;
  resolved_exclusions?: string[];
  stay?: Stay;
  /** Where the traveller sets off from, as written ("Beirut, Lebanon"). */
  origin?: string;
  /** Locked activities: id -> keep the place, or keep the place and its time. */
  locks?: Record<string, 'place' | 'time'>;
  /** Further cities after the trip's destination, in order, each with its days and hotel. */
  cities?: { destination: Destination; days: number; stay?: Stay }[];
  journey?: {
    arrive: string;
    depart: string;
    by: 'flight' | 'ground';
    airport: string;
    minutes: number;
    abroad: boolean;
  };
};
export type PlanningInfo = {
  preferences: PlanningPreferences;
  method: 'curated' | 'discovery' | 'ai';
  routes: 'estimated' | 'checked';
  checkedAt?: string;
};
export type CuratedPlace = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  tag: string;
  duration: number;
  free: boolean;
  source: string;
  checked: string;
  openingHours: null;
  avoidTags: string[];
};
export type PlaceCatalog = {
  destinationId: number;
  neighborhoods: { name: string; places: CuratedPlace[] }[];
}[];
export const curatedCatalog: PlaceCatalog = catalog;
export function isCatalogCity(value: unknown): value is PlaceCatalog[number] {
  if (!value || typeof value !== 'object') return false;
  const city = value as PlaceCatalog[number];
  return (
    Number.isInteger(city.destinationId) &&
    Array.isArray(city.neighborhoods) &&
    city.neighborhoods.length > 0 &&
    city.neighborhoods.length <= 30 &&
    city.neighborhoods.every(
      (area) =>
        area &&
        typeof area.name === 'string' &&
        area.name.length <= 120 &&
        Array.isArray(area.places) &&
        area.places.length <= 100 &&
        area.places.every(
          (p) =>
            p &&
            typeof p.id === 'string' &&
            /^Q[0-9]+$/.test(p.id) &&
            typeof p.name === 'string' &&
            p.name.length > 0 &&
            p.name.length <= 150 &&
            Number.isFinite(p.latitude) &&
            Math.abs(p.latitude) <= 90 &&
            Number.isFinite(p.longitude) &&
            Math.abs(p.longitude) <= 180 &&
            typeof p.tag === 'string' &&
            Number.isInteger(p.duration) &&
            p.duration >= 15 &&
            p.duration <= 240 &&
            typeof p.free === 'boolean' &&
            typeof p.source === 'string' &&
            p.source.startsWith('https://') &&
            typeof p.checked === 'string' &&
            p.openingHours === null &&
            Array.isArray(p.avoidTags) &&
            p.avoidTags.every((tag) =>
              ['Museums', 'Shopping', 'Hills and stairs', 'Busy landmarks'].includes(tag),
            ),
        ),
    )
  );
}
const catalogSourcePlace = (activity: Activity) =>
  curatedCatalog
    .flatMap((city) => city.neighborhoods.flatMap((area) => area.places))
    .find(
      (p) =>
        activity.activity_id.startsWith(`place-${p.id}-`) &&
        activity.title === p.name &&
        activity.place?.latitude != null &&
        activity.place?.longitude != null &&
        Math.abs(activity.place.latitude - p.latitude) < 0.00001 &&
        Math.abs(activity.place.longitude - p.longitude) < 0.00001,
    );

export const sourcePlace = (activity: Activity) => {
  const known = catalogSourcePlace(activity);
  if (known) return known;
  const match = activity.notes.match(/Source: (https:\/\/en\.wikipedia\.org\/\?curid=([0-9]+))/);
  if (match && activity.activity_id.startsWith(`place-wiki-en-${match[2]}-`))
    return {
      id: `wiki-en-${match[2]}`,
      name: activity.title,
      source: match[1],
      checked: 'Source retrieved for this preview',
    };
  return undefined;
};

export function distanceKm(
  a: Pick<CuratedPlace, 'latitude' | 'longitude'>,
  b: Pick<CuratedPlace, 'latitude' | 'longitude'>,
) {
  const rad = Math.PI / 180;
  const x =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
export function excluded(p: CuratedPlace, prefs: PlanningPreferences) {
  const title = p.name.toLowerCase();
  if (prefs.avoid.some((tag) => p.avoidTags.includes(tag))) return true;
  return prefs.exclude
    .split(/[,;\n]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((term) => {
      const normalize = (value: string) =>
        value
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\b(museum|market|park|mall|landmark)s\b/g, '$1');
      return normalize(`${title} ${p.tag} ${p.avoidTags.join(' ')}`).includes(normalize(term));
    });
}

export function buildCuratedPlan(
  details: ReviewedTrip,
  prefs: PlanningPreferences,
  places: PlaceCatalog = curatedCatalog,
): Plan {
  const plan = createEmptyPlan(details);
  plan.title = `${details.destination.city_name} at your pace`;
  plan.planning = { preferences: structuredClone(prefs), method: 'curated', routes: 'estimated' };
  const neighborhoods =
    places.find((city) => city.destinationId === details.destination.destination_id)
      ?.neighborhoods ?? [];
  const ranked = neighborhoods
    .map((area, index) => ({
      ...area,
      index,
      places: area.places.filter(
        (p) => !excluded(p, prefs) && (Number(details.budget_amount) !== 0 || p.free),
      ),
    }))
    .filter((a) => a.places.length)
    .sort(
      (a, b) =>
        b.places.filter((p) => prefs.focus.includes(p.tag)).length -
          a.places.filter((p) => prefs.focus.includes(p.tag)).length || a.index - b.index,
    );
  plan.days = plan.days.map((day, dayIndex) => {
    const area = ranked[dayIndex];
    if (!area) return { ...day, day_title: 'A day to make your own' };
    const available = [...area.places];
    const selected: CuratedPlace[] = [];
    // Keep one named neighborhood per day, then visit its stops in nearest-neighbor order.
    while (available.length && selected.length < prefs.pace) {
      if (selected.length)
        available.sort((a, b) => distanceKm(selected.at(-1)!, a) - distanceKm(selected.at(-1)!, b));
      const next = available.shift()!;
      if (
        selected.length &&
        distanceKm(selected.at(-1)!, next) > (prefs.walking === 'short' ? 1.0 : 2.5)
      )
        continue;
      selected.push(next);
    }
    let cursor = minutes(prefs.start);
    const activities: Activity[] = [];
    selected.forEach((place, index) => {
      const travel = index
        ? Math.max(5, Math.ceil(((distanceKm(selected[index - 1], place) * 1.35) / 4.2) * 60))
        : 0;
      if (index) cursor += travel + 15;
      const finish = cursor + place.duration;
      if (finish > 18 * 60 + 30) return;
      activities.push({
        activity_id: `place-${place.id}-${dayIndex}`,
        place_id: null,
        sequence_no: activities.length + 1,
        title: place.name,
        start_time: clock(cursor),
        end_time: clock(finish),
        travel_minutes_before: index ? travel : null,
        origin: 'user',
        place: { name: place.name, latitude: place.latitude, longitude: place.longitude },
        notes: `${area.name}. Source: ${place.source}\nPlace identity and coordinates checked ${place.checked}. Suggested visit duration, not a reservation. Check current opening hours and admission before visiting. Walking times are approximate until you check the walking routes.`,
        costs: [
          {
            category: 'activity',
            estimated_amount: place.free ? '0.00' : null,
            estimate_source: place.free
              ? 'Public-area visit; extras not included'
              : 'Check current admission',
          },
          {
            category: 'local_travel',
            estimated_amount: '0.00',
            estimate_source: 'Walking; transport not included',
          },
        ],
      });
      cursor = finish;
      if (index === Math.min(selected.length - 1, prefs.pace === 2 ? 0 : 1)) {
        // An early morning finish becomes coffee and wandering until lunch is over.
        const restEnds = index < selected.length - 1 ? Math.max(cursor + 75, 13 * 60) : cursor + 75;
        activities.push({
          activity_id: `break-${dayIndex}-${crypto.randomUUID()}`,
          place_id: null,
          sequence_no: activities.length + 1,
          title: 'Lunch, coffee & free time',
          start_time: clock(cursor + 15),
          end_time: clock(restEnds),
          travel_minutes_before: 0,
          origin: 'user',
          place: null,
          notes: `An unbooked break in ${area.name}. Choose a nearby cafe or a place to rest. No restaurant reservation or availability is assumed.`,
          costs: [
            {
              category: 'food',
              estimated_amount: null,
              estimate_source: 'Choose a nearby cafe or restaurant',
            },
          ],
        });
        cursor = restEnds;
      }
    });
    return { ...day, day_title: area.name, activities };
  });
  return plan;
}

export async function checkWalkingRoutes(
  plan: Plan,
  onProgress: (text: string) => void,
  signal: AbortSignal,
): Promise<Plan> {
  const next = structuredClone(plan);
  const populated = next.days.filter((day) => day.activities.filter((a) => a.place).length >= 2);
  if (!populated.length) throw new Error('This plan has no pair of located stops to route.');
  for (let i = 0; i < populated.length; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 1100));
    signal.throwIfAborted();
    const day = populated[i];
    const located = day.activities.filter((a) => a.place);
    const points = located.map((a) => `${a.place!.longitude},${a.place!.latitude}`).join(';');
    onProgress(`Checking ${day.day_title} (${i + 1} of ${populated.length})…`);
    const response = await fetch(
      `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${points}?overview=false&steps=false`,
      { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) },
    );
    if (!response.ok)
      throw new Error(
        'The walking route service is unavailable. Your original plan is unchanged. Try again later.',
      );
    const result = await response.json();
    const legs = result.routes?.[0]?.legs;
    if (
      result.code !== 'Ok' ||
      !Array.isArray(legs) ||
      legs.length !== located.length - 1 ||
      legs.some(
        (leg: { duration: number }) =>
          !Number.isFinite(leg.duration) || leg.duration < 0 || leg.duration > 5400,
      )
    )
      throw new Error('A reliable walking route could not be found. Check these stops manually.');
    located.slice(1).forEach((a, j) => {
      a.travel_minutes_before = Math.max(1, Math.ceil(legs[j].duration / 60));
      a.notes +=
        '\nWalking estimate checked with OSRM / OpenStreetMap. Not live traffic or transit data.';
    });
    // Breakfast, dinner and the way back to the hotel keep their own times.
    const core = day.activities.filter((a) => !a.activity_id.startsWith('frame-'));
    let cursor = minutes(next.planning?.preferences.start ?? core[0].start_time);
    const retimed = core.map((a, j) => {
      const duration = minutes(a.end_time) - minutes(a.start_time);
      if (j) cursor += (a.travel_minutes_before ?? 0) + 15;
      const updated = { ...a, start_time: clock(cursor), end_time: clock(cursor + duration) };
      cursor += duration;
      return updated;
    });
    day.activities = day.activities.map((a) =>
      a.activity_id.startsWith('frame-') ? a : retimed.shift()!,
    );
    if (cursor > 18 * 60 + 30)
      throw new Error(
        'The checked walks make a day too long. Remove a stop or choose a slower pace, then check again.',
      );
  }
  if (next.planning)
    next.planning = { ...next.planning, routes: 'checked', checkedAt: new Date().toISOString() };
  return next;
}
