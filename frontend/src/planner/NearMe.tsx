import { useRef, useState } from 'react';
import { useAuth } from '../auth';

type Kind = 'cafe' | 'restaurant' | 'pharmacy' | 'toilets' | 'atm' | 'supermarket';
type Found = {
  name: string;
  latitude: number;
  longitude: number;
  distance_m: number | null;
  walk_minutes: number | null;
  open_now: boolean | null;
  hours: string | null;
  source: string | null;
};

const KINDS: [Kind, string][] = [
  ['cafe', 'Coffee'],
  ['restaurant', 'Food'],
  ['pharmacy', 'Pharmacy'],
  ['toilets', 'Toilets'],
  ['atm', 'Cash'],
  ['supermarket', 'Shop'],
];

type Status =
  | { kind: 'idle' }
  | { kind: 'locating' | 'searching'; what: Kind }
  | { kind: 'done'; what: Kind; places: Found[] }
  | { kind: 'error'; message: string };

const distance = (m: number) =>
  m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;

/** Everyday needs close to where the traveller is now. The location is asked for only when
 * a button is pressed, sent for that one search and not kept. */
export function NearMe({ date, minute }: { date: string; minute: number }) {
  const { post } = useAuth();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const here = useRef<{ latitude: number; longitude: number; at: number } | null>(null);

  const search = async (what: Kind) => {
    try {
      // Reuse a location from the last two minutes; otherwise ask the browser.
      if (!here.current || Date.now() - here.current.at > 120000) {
        setStatus({ kind: 'locating', what });
        if (!('geolocation' in navigator)) throw new Error('nolocation');
        const position = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 15000,
            maximumAge: 60000,
          }),
        );
        here.current = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          at: Date.now(),
        };
      }
      setStatus({ kind: 'searching', what });
      const result = await post<{ places: Found[] }>('/nearby', {
        latitude: here.current.latitude,
        longitude: here.current.longitude,
        kind: what,
        date,
        minute,
      });
      setStatus({ kind: 'done', what, places: result.places });
    } catch (error) {
      const denied =
        (error instanceof Error && error.message === 'nolocation') ||
        (typeof error === 'object' && error !== null && 'code' in error);
      setStatus({
        kind: 'error',
        message: denied
          ? 'Your location isn’t available. Allow location for this site in your browser, then try again.'
          : error instanceof Error
            ? error.message
            : 'The search didn’t work. Try again in a moment.',
      });
    }
  };

  const busy = status.kind === 'locating' || status.kind === 'searching';
  const label = (what: Kind) => KINDS.find(([k]) => k === what)![1].toLowerCase();
  return (
    <section className="near-me" aria-labelledby="near-me-title">
      <h3 id="near-me-title">Near you</h3>
      <p className="near-me-intro">
        Find the closest one to where you are now. Your location is used for this search only.
      </p>
      <div className="near-me-kinds" role="group" aria-label="What are you looking for?">
        {KINDS.map(([kind, name]) => (
          <button
            key={kind}
            type="button"
            className="chip"
            aria-pressed={'what' in status && status.what === kind}
            disabled={busy}
            onClick={() => void search(kind)}
          >
            {name}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {status.kind === 'locating' ? <p>Finding where you are…</p> : null}
        {status.kind === 'searching' ? <p>Looking for {label(status.what)} nearby…</p> : null}
        {status.kind === 'error' ? <p className="form-error">{status.message}</p> : null}
        {status.kind === 'done' && status.places.length === 0 ? (
          <p>Nothing listed within about a kilometre. Try another kind, or ask a local.</p>
        ) : null}
      </div>
      {status.kind === 'done' && status.places.length ? (
        <>
          <ul className="near-me-list" aria-label={`Closest ${label(status.what)}`}>
            {status.places.map((place) => (
              <li key={`${place.latitude},${place.longitude}`}>
                <div>
                  <strong>{place.name}</strong>
                  <span>
                    {place.distance_m !== null ? distance(place.distance_m) : ''}
                    {place.walk_minutes ? ` · about ${place.walk_minutes} min walk` : ''}
                    {place.open_now === true
                      ? ' · listed as open now'
                      : place.open_now === false
                        ? ' · listed as closed now'
                        : ' · hours not listed'}
                  </span>
                  {place.hours ? <small>Hours: {place.hours}</small> : null}
                </div>
                <a
                  href={`https://www.google.com/maps/dir/?${new URLSearchParams({
                    api: '1',
                    travelmode: 'walking',
                    destination: `${place.latitude},${place.longitude}`,
                  })}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Directions ↗
                </a>
              </li>
            ))}
          </ul>
          <p className="today-note">
            From OpenStreetMap. Distances are straight-line estimates; check hours before you go.
          </p>
        </>
      ) : null}
    </section>
  );
}
