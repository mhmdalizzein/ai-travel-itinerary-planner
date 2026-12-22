import type { Plan } from '../planner/model';
import { isPlan } from '../planner/storage';
import { photo } from '../home/city-photos';
import type { Destination } from '../trips';
import type { Continent } from './continents';

/** One of our own ready-made trips (built by scripts/build-guides.mjs). */
export type GuideSummary = {
  slug: string;
  title: string;
  city: string;
  country: string;
  query: string;
  photo?: string;
  /** A Wikipedia photo of the first city, for guides without a bundled one. */
  photo_url?: string;
  photo_page?: string;
  continent?: Continent;
  /** The cities in order with their days; one entry for a one-city guide. */
  route?: { city: string; country: string; query: string; days: number }[];
  /** How to travel from each city to the next: the way, a typical time and a short note. */
  legs?: { by: 'train' | 'bus' | 'car' | 'flight' | 'ferry'; time: string; note: string }[];
  visa?: string;
  days: number;
  interests: string;
  currency: string;
  estimated_total: string;
  highlights: string[];
  built_at: string;
};
export type Guide = GuideSummary & { plan: Plan };

/** e.g. "USD 234": every guide is priced in USD. */
export const guideCost = (g: GuideSummary) =>
  `${g.currency} ${Math.round(Number(g.estimated_total)).toLocaleString('en-US')}`;

const folder = `${import.meta.env.BASE_URL}guides/`;

export async function loadGuides(signal?: AbortSignal): Promise<GuideSummary[]> {
  const response = await fetch(`${folder}index.json`, { signal });
  if (!response.ok) throw new Error('The guides could not be loaded. Try again.');
  const list: unknown = await response.json();
  return Array.isArray(list) ? (list as GuideSummary[]) : [];
}

export async function loadGuide(slug: string, signal?: AbortSignal): Promise<Guide> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) throw new Error('This guide does not exist.');
  const response = await fetch(`${folder}${slug}.json`, { signal });
  // A missing file can come back as the app's own page, so check what arrived.
  const guide = response.ok ? ((await response.json().catch(() => null)) as Guide | null) : null;
  if (!guide || !isPlan(guide.plan)) throw new Error('This guide does not exist.');
  return guide;
}

/** A warning about one weekday ("May be closed … on Monday") only holds for that date;
 * on other dates it becomes the plain listed hours. */
export function neutralHours(notes: string) {
  return notes.replace(
    /May be closed at this time on \w+: OpenStreetMap lists the hours as (.+?)\. Check before you go\./g,
    'OpenStreetMap lists the hours as $1; confirm before you go.',
  );
}

function shift(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The guide as the traveller's own trip: their dates, their departure city, a new id. */
export function tripFromGuide(
  guide: Guide,
  destination: Destination,
  startDate: string,
  origin: string,
  more: Destination[] = [],
): Plan {
  const plan = structuredClone(guide.plan);
  const offset = Math.round(
    (Date.parse(`${startDate}T00:00:00Z`) - Date.parse(`${plan.details.start_date}T00:00:00Z`)) /
      86400000,
  );
  plan.id = `trip-${crypto.randomUUID()}`;
  plan.details = {
    ...plan.details,
    destination,
    start_date: startDate,
    end_date: shift(plan.details.end_date, offset),
  };
  plan.days = plan.days.map((day) => ({
    ...day,
    day_date: shift(day.day_date, offset),
    activities:
      offset % 7 === 0
        ? day.activities
        : day.activities.map((a) => ({ ...a, notes: neutralHours(a.notes) })),
  }));
  if (plan.planning) {
    const preferences = { ...plan.planning.preferences, origin: origin.trim().slice(0, 150) };
    // Further cities use this installation's own records, looked up like the first one.
    if (preferences.cities?.length)
      preferences.cities = preferences.cities.map((c, i) => ({
        ...c,
        destination: more[i] ?? c.destination,
      }));
    plan.planning = { ...plan.planning, preferences };
  }
  return plan;
}

/** The guide's cities, also for guides built before routes were recorded. */
export const guideRoute = (g: GuideSummary) =>
  g.route?.length ? g.route : [{ city: g.city, country: g.country, query: g.query, days: g.days }];

/** The guide's photo: our own bundled one, else the Wikipedia one recorded when it was built. */
/** The countries a guide goes through, in route order: "Czechia · Austria · Hungary". */
export const guideCountries = (g: GuideSummary) =>
  [...new Set(guideRoute(g).map((r) => r.country))].join(' · ');

export const guidePhoto = (g: GuideSummary, small = true) =>
  g.photo ? photo(g.photo, small) : (g.photo_url ?? '');

/** The icon and the word for each way of travelling between cities. */
export const LEG_ICON = {
  train: 'train',
  bus: 'bus',
  car: 'car',
  flight: 'plane',
  ferry: 'ferry',
} as const;
export const LEG_NAME = {
  train: 'train',
  bus: 'coach',
  car: 'car',
  flight: 'flight',
  ferry: 'ferry',
} as const;
