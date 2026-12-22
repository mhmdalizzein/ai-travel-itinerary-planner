import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Glyph } from '../components/Icon';
import type { Plan } from './model';

type Hotel = {
  name: string;
  latitude: number;
  longitude: number;
  per_night: string;
  total: string;
  currency: string;
  stars: number | null;
  rating: number | null;
  reviews: number | null;
  photo: string;
  website: string;
  walk_minutes: number | null;
};
type Found = { hotels: Hotel[]; nights: number; link: string; checked: string; source: string };
type Sort = 'best' | 'price' | 'rating';

const STARS = [null, 2, 3, 4, 5] as const;
const SORTS: { value: Sort; label: string }[] = [
  { value: 'best', label: 'Best match' },
  { value: 'price', label: 'Lowest price' },
  { value: 'rating', label: 'Top rated' },
];
const usd = (v: string | number) =>
  `USD ${Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
// One search per set of choices; going back to earlier choices costs nothing.
const cache = new Map<string, Promise<Found>>();

/**
 * Every hotel Google Hotels lists in the city for the trip's nights, with its real price,
 * class, guest rating and photo. The traveller narrows it by stars and price and sorts it.
 */
export function HotelBrowser({
  plan,
  city,
  name,
  firstDay,
  multi,
  stayLabel,
  Heading,
  fallback,
}: {
  plan: Plan;
  city: number;
  name: string;
  firstDay: number;
  multi: boolean;
  stayLabel?: string;
  Heading: 'h3' | 'h4';
  /** Shown when Google Hotels can't be reached: hotels near the stops, without prices. */
  fallback?: ReactNode;
}) {
  const { post } = useAuth();
  const send = useRef(post);
  send.current = post;
  const navigate = useNavigate();
  const [stars, setStars] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>('best');
  const [max, setMax] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const trip = JSON.stringify([plan.id, plan.details.start_date, plan.details.end_date, city]);

  useEffect(() => {
    let live = true;
    const key = JSON.stringify([trip, stars, sort, max]);
    setBusy(true);
    setError('');
    let request = cache.get(key);
    if (!request) {
      request = send.current<Found>('/hotels/browse', {
        plan,
        city,
        stars,
        sort,
        max_price: max,
      });
      cache.set(key, request);
      request.catch(() => cache.delete(key));
    }
    request
      .then((r) => live && setFound(r))
      .catch((e: unknown) => {
        if (!live) return;
        setFound(null);
        setError(e instanceof Error ? e.message : 'Hotels could not be checked just now.');
      })
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
    // The key holds every part of the trip and choices the list depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip, stars, sort, max]);

  function applyMax(event: FormEvent) {
    event.preventDefault();
    const value = Math.round(Number(typed));
    setMax(typed.trim() && value >= 20 ? Math.min(value, 5000) : null);
  }

  return (
    <section
      className="hotel-browser"
      aria-labelledby={`hotel-browser-title-${city}`}
      aria-busy={busy}
    >
      <Heading id={`hotel-browser-title-${city}`}>
        Choose your hotel{multi ? ` in ${name}` : ''}
      </Heading>
      <div className="hotel-filters">
        <div className="hotel-filter" role="group" aria-label="Hotel class">
          {STARS.map((s) => (
            <button
              key={s ?? 'any'}
              type="button"
              className="chip"
              aria-pressed={stars === s}
              onClick={() => setStars(s)}
            >
              {s ? `${s}★` : 'Any class'}
            </button>
          ))}
        </div>
        <div className="hotel-filter" role="group" aria-label="Sort hotels">
          {SORTS.map((s) => (
            <button
              key={s.value}
              type="button"
              className="chip"
              aria-pressed={sort === s.value}
              onClick={() => setSort(s.value)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <form className="hotel-max" onSubmit={applyMax}>
          <label htmlFor={`hotel-max-${city}`}>Up to</label>
          <input
            id={`hotel-max-${city}`}
            inputMode="numeric"
            placeholder="any price"
            value={typed}
            maxLength={5}
            onChange={(e) => setTyped(e.target.value.replace(/[^0-9]/g, ''))}
          />
          <span>USD a night</span>
          <button type="submit" className="button small secondary">
            Apply
          </button>
        </form>
      </div>

      {busy ? (
        <ul className="hotel-cards" aria-hidden="true">
          {[0, 1, 2, 3].map((n) => (
            <li key={n} className="hotel-card skeleton">
              <span className="hotel-card-photo" />
              <span className="skeleton-line" />
              <span className="skeleton-line short" />
            </li>
          ))}
        </ul>
      ) : error ? (
        <>
          <p className="flight-note" role="status">
            {error}
          </p>
          {fallback}
        </>
      ) : found && found.hotels.length ? (
        <>
          <p className="flight-note" aria-live="polite">
            {found.hotels.length} hotels · real prices on {found.source} for your {found.nights}{' '}
            {found.nights === 1 ? 'night' : 'nights'}, taxes included. Prices can change until you
            book.
          </p>
          <ul className="hotel-cards">
            {found.hotels.map((h) => {
              const chosen = stayLabel?.startsWith(h.name);
              return (
                <li key={`${h.name}-${h.latitude}`} className="hotel-card">
                  {h.photo ? (
                    <img
                      className="hotel-card-photo"
                      src={h.photo}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
                    />
                  ) : (
                    <span className="hotel-card-photo" />
                  )}
                  <div className="hotel-card-body">
                    <strong className="hotel-card-name">{h.name}</strong>
                    <span className="hotel-card-meta">
                      {h.stars ? <span className="stars">{'★'.repeat(h.stars)}</span> : null}
                      {h.rating ? (
                        <span>
                          {h.rating.toFixed(1)}/5
                          {h.reviews ? ` (${h.reviews.toLocaleString('en-US')} reviews)` : ''}
                        </span>
                      ) : null}
                      {h.walk_minutes && h.walk_minutes <= 45 ? (
                        <span>{h.walk_minutes} min walk to your stops</span>
                      ) : null}
                    </span>
                    <span className="hotel-card-price">
                      <strong>{usd(h.per_night)}</strong> a night · {usd(h.total)} for{' '}
                      {found.nights} {found.nights === 1 ? 'night' : 'nights'}
                    </span>
                    <span className="hotel-card-actions">
                      {chosen ? (
                        <span className="hotel-pick-chosen">
                          <Glyph name="check" /> Your hotel
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="button small"
                          onClick={() =>
                            navigate(`/itinerary${multi ? `?day=${firstDay + 1}` : ''}`, {
                              state: {
                                chatDraft: `I’m staying at ${h.name}${multi ? ` in ${name}` : ''}`,
                              },
                            })
                          }
                        >
                          {stayLabel ? 'Switch to this hotel' : 'Start my days here'}
                        </button>
                      )}
                      {h.website ? (
                        <a href={h.website} target="_blank" rel="noopener noreferrer nofollow">
                          Website ↗
                        </a>
                      ) : null}
                      {found.link ? (
                        <a href={found.link} target="_blank" rel="noopener noreferrer">
                          Book on Google ↗
                        </a>
                      ) : null}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="flight-note" role="status">
          No {stars ? `${stars}★ ` : ''}hotels
          {max ? ` under USD ${max} a night` : ''} for your dates.{' '}
          {stars || max ? 'Try another class or a higher price.' : ''}
        </p>
      )}
    </section>
  );
}
