import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import type { Plan } from './model';

export type Pick = {
  name: string;
  kind: string;
  stars: number | null;
  latitude: number;
  longitude: number;
  website: string;
  source: string;
  walk_minutes: number | null;
  matches: boolean;
};
export type Picks = {
  tier: 'budget' | 'mid' | 'comfort';
  tier_label: string;
  about: string;
  daily_eur: number | null;
  daily_usd?: number | null;
  picks: Pick[];
};

// One lookup per trip shape, shared by the itinerary checklist and the Hotels tab.
const cache = new Map<string, Promise<Picks>>();

function key(plan: Plan, city: number) {
  return JSON.stringify([
    plan.id,
    city,
    plan.planning?.preferences.cities?.map((c) => [c.destination.destination_id, c.days]),
    plan.details.budget_amount,
    plan.details.currency_code,
    plan.details.start_date,
    plan.details.end_date,
    plan.days.map((d) => d.activities.map((a) => [a.place?.latitude, a.place?.longitude])),
  ]);
}

/** Real hotels near the plan's stops, in the class the trip's budget points to. */
export function useHotelPicks(plan: Plan, enabled = true, city = 0) {
  const { post } = useAuth();
  const send = useRef(post);
  send.current = post;
  const [picks, setPicks] = useState<Picks | null>(null);
  const [error, setError] = useState('');
  const id = key(plan, city);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setPicks(null);
    setError('');
    let request = cache.get(id);
    if (!request) {
      request = send
        .current<Picks>('/hotels/pick', city ? { plan, city } : { plan })
        .then((result) => {
          if (!Array.isArray(result?.picks))
            throw new Error('Hotel suggestions could not be read.');
          return result;
        });
      cache.set(id, request);
      // A failure may be temporary; the next visit asks again.
      request.catch(() => cache.delete(id));
    }
    request
      .then((result) => {
        if (live) setPicks(result);
      })
      .catch((e: unknown) => {
        if (live)
          setError(e instanceof Error ? e.message : 'Hotel suggestions are unavailable right now.');
      });
    return () => {
      live = false;
    };
    // The key captures every part of the plan the picks depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, enabled]);
  return { picks, error };
}
