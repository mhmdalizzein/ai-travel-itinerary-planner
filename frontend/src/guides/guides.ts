import type { Plan } from '../planner/model';
import { isPlan } from '../planner/storage';
import type { Destination } from '../trips';

/** One of our own ready-made trips (built by scripts/build-guides.mjs). */
export type GuideSummary = {
  slug: string;
  title: string;
  city: string;
  country: string;
  query: string;
  photo: string;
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
  if (plan.planning)
    plan.planning = {
      ...plan.planning,
      preferences: { ...plan.planning.preferences, origin: origin.trim().slice(0, 150) },
    };
  return plan;
}
