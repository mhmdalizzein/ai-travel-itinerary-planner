import { useEffect, useRef, useState } from 'react';
import { usePlanner } from './context';
import { checkWalkingRoutes, sourcePlace } from './curated';

export function PlanningSummary() {
  const { plan, setPlan } = usePlanner();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const latest = useRef(plan);
  latest.current = plan;
  useEffect(() => () => abort.current?.abort(), []);
  if (!plan?.planning) return null;
  const current = plan;
  const info = plan.planning;
  const sources = plan.days.flatMap((day) => day.activities.map(sourcePlace).filter((p) => !!p));
  async function verify() {
    if (busy) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError('');
    try {
      const updated = await checkWalkingRoutes(current, setStatus, controller.signal);
      if (!controller.signal.aborted) {
        if (latest.current !== current)
          throw new Error(
            'Your trip changed during the route check. Check routes again to use your latest stops.',
          );
        setPlan(updated);
        setStatus('Walking routes checked. Save the trip to keep the updated timings.');
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(
          e instanceof Error ? e.message : 'Routes could not be checked. Your plan is unchanged.',
        );
        setStatus('');
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="planning-summary" aria-label="How this itinerary was planned">
      <div>
        <span className="section-kicker">Your travel style</span>
        <h2>Up to {info.preferences.pace} main stops per day, with a break.</h2>
        <p>
          Starts no earlier than {info.preferences.start}. {info.preferences.day_style || ''}{' '}
          {info.preferences.avoid.length ? `Skipping: ${info.preferences.avoid.join(', ')}.` : ''}
        </p>
        <div className="plan-evidence">
          <span>
            {['discovery', 'ai'].includes(info.method)
              ? info.method === 'ai'
                ? 'AI itinerary · source-listed places'
                : 'Source-listed places'
              : 'Example catalog places'}
          </span>
          <span>
            {info.routes === 'checked' ? 'Walking routes checked' : 'Walking times estimated'}
          </span>
          <span>Opening hours need checking</span>
        </div>
      </div>
      <div className="route-check">
        <button className="button secondary" disabled={busy} onClick={() => void verify()}>
          {busy ? 'Checking routes…' : 'Check walking routes'}
        </button>
        <small>
          Uses OSRM / OpenStreetMap. External service; walking estimates are not guaranteed arrival
          times.
        </small>
        {status ? <p role="status">{status}</p> : null}
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </div>
      <details>
        <summary>Places and sources ({sources.length})</summary>
        <p>
          {['discovery', 'ai'].includes(info.method)
            ? 'Places and coordinates were retrieved from Wikipedia for this preview. Source links do not confirm public access, current prices or opening hours.'
            : 'Example place identities and coordinates were checked on 9 December 2026. Confirm current details with the venue.'}
        </p>
        {plan.details.destination.source_url ? (
          <p>
            Destination location:{' '}
            <a href={plan.details.destination.source_url} target="_blank" rel="noreferrer">
              GeoNames
            </a>
            , via{' '}
            <a href="https://open-meteo.com/en/docs/geocoding-api" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            .
          </p>
        ) : null}
        <ul>
          {sources.map((place, i) => (
            <li key={`${place.id}-${i}`}>
              <a href={place.source} target="_blank" rel="noreferrer">
                {place.name}
              </a>
            </li>
          ))}
        </ul>
        <p>
          Map data ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap contributors
          </a>
          . Routing by{' '}
          <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">
            FOSSGIS / OSRM
          </a>
          .{' '}
          <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">
            Improve the map
          </a>
          .
        </p>
      </details>
    </section>
  );
}
