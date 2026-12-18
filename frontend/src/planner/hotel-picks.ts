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
  price?: HotelPrice | null;
};
/** A hotel's real price for the trip's nights, from Google Hotels. */
export type HotelPrice = {
  per_night: string;
  total: string;
  nights: number;
  currency: string;
  name: string;
  link: string;
  checked: string;
  source: string;
};
export type Picks = {
  tier: 'budget' | 'mid' | 'comfort';
  tier_label: string;
  about: string;
  daily_eur: number | null;
  daily_usd?: number | null;
  picks: Pick[];
  stay_price?: HotelPrice | null;
};

// One lookup per trip shape, shared by the itinerary checklist and the Hotels tab.
const cache = new Map<string, Promise<Picks>>();

function key(plan: Plan, city: number, prices: boolean) {
  return JSON.stringify([
    plan.id,
    city,
    prices,
    plan.planning?.preferences.cities?.map((c) => [c.destination.destination_id, c.days]),
    plan.details.budget_amount,
    plan.details.currency_code,
    plan.details.start_date,
    plan.details.end_date,
    plan.planning?.preferences.stay?.label,
    plan.days.map((d) => d.activities.map((a) => [a.place?.latitude, a.place?.longitude])),
  ]);
}

/** Real hotels near the plan's stops, in the class the trip's budget points to. */
/** prices: also price each suggestion (the Hotels tab); each costs one of the month's searches. */
export function useHotelPicks(plan: Plan, enabled = true, city = 0, prices = false) {
  const { post } = useAuth();
  const send = useRef(post);
  send.current = post;
  const [picks, setPicks] = useState<Picks | null>(null);
  const [error, setError] = useState('');
  const id = key(plan, city, prices);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setPicks(null);
    setError('');
    let request = cache.get(id);
    if (!request) {
      request = send
        .current<Picks>('/hotels/pick', {
          plan,
          ...(city ? { city } : {}),
          ...(prices ? { prices } : {}),
        })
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

/** "USD 942 for 2 nights (USD 471 a night)". */
export function hotelPriceText(price: HotelPrice) {
  const n = (v: string) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return `${price.currency} ${n(price.total)} for ${price.nights} ${price.nights === 1 ? 'night' : 'nights'} (${price.currency} ${n(price.per_night)} a night)`;
}
