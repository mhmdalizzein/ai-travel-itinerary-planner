import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { usePlanner } from './context';
import type { Plan } from './model';

type Option = {
  mode: 'taxi' | 'bus_train' | 'flight';
  title: string;
  airports: string;
  minutes: number | null;
  price: { low: number; high: number; currency: string; basis: string } | null;
  link: string;
  link_label: string;
  second_link: string;
  second_label: string;
};
type Route = {
  origin: string;
  distance_km: number | null;
  same_country: boolean;
  options: Option[];
  message: string;
};

const icons = { taxi: '🚕', bus_train: '🚆', flight: '✈' } as const;
const cache = new Map<string, Promise<Route>>();

function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

/** Flights, trains, buses or a taxi from where the traveller lives to the trip. */
export function GettingThere({ plan }: { plan: Plan }) {
  const { post } = useAuth();
  const { setPlan } = usePlanner();
  const send = useRef(post);
  send.current = post;
  const origin = plan.planning?.preferences.origin?.trim() ?? '';
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const key = JSON.stringify([
    origin,
    plan.details.destination.latitude,
    plan.details.destination.longitude,
    plan.details.start_date,
    plan.details.end_date,
    plan.details.currency_code,
  ]);

  useEffect(() => {
    if (!origin) return;
    let live = true;
    setRoute(null);
    setError('');
    setChoices([]);
    let request = cache.get(key);
    if (!request) {
      request = send.current<Route>('/getting-there', { origin, plan });
      cache.set(key, request);
      request.catch(() => cache.delete(key));
    }
    request
      .then((result) => live && setRoute(result))
      .catch((e: unknown) => {
        if (!live) return;
        setError(e instanceof Error ? e.message : 'Travel options are unavailable right now.');
        if (e instanceof ApiError)
          setChoices(
            Object.entries(e.fields)
              .filter(([name]) => name.startsWith('choice_'))
              .map(([, value]) => value),
          );
      });
    return () => {
      live = false;
    };
    // The key holds every part of the plan the options depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function setOrigin(value: string) {
    if (!plan.planning) return;
    setPlan({
      ...plan,
      planning: { ...plan.planning, preferences: { ...plan.planning.preferences, origin: value } },
    });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (typed.trim().length >= 2) setOrigin(typed.trim().slice(0, 150));
  }

  if (!plan.planning) return null;
  const city = plan.details.destination.city_name;
  return (
    <section className="getting-there" aria-labelledby="getting-there-title">
      <h2 id="getting-there-title">
        Getting to {city}
        {route?.origin ? <span> from {route.origin}</span> : null}
      </h2>
      {!origin ? (
        <form className="getting-there-form" onSubmit={submit}>
          <label htmlFor="getting-there-origin">Where are you travelling from?</label>
          <div>
            <input
              id="getting-there-origin"
              value={typed}
              maxLength={150}
              placeholder="e.g. Beirut, Lebanon"
              autoComplete="address-level2"
              onChange={(e) => setTyped(e.target.value)}
            />
            <button className="button secondary" type="submit">
              Show the way there
            </button>
          </div>
        </form>
      ) : null}
      {origin && !route && !error ? (
        <p className="flight-note" aria-live="polite">
          Finding flights, trains and taxis from {origin}…
        </p>
      ) : null}
      {error ? (
        <div className="getting-there-error" role="alert">
          <p>{error}</p>
          {choices.length ? (
            <div className="place-choices" role="group" aria-label="Matching cities">
              {choices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className="chip"
                  onClick={() => setOrigin(choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
          ) : null}
          <button type="button" className="text-button" onClick={() => setOrigin('')}>
            Change where you’re travelling from
          </button>
        </div>
      ) : null}
      {route ? (
        <>
          {route.options.length ? (
            <ul className="getting-there-list">
              {route.options.map((option) => (
                <li key={option.mode} className="getting-there-option">
                  <span className="checklist-icon" aria-hidden="true">
                    {icons[option.mode]}
                  </span>
                  <div>
                    <strong>{option.title}</strong>
                    <span className="hotel-pick-meta">
                      {[
                        option.airports,
                        option.minutes
                          ? `about ${duration(option.minutes)}${option.mode === 'flight' ? ' flying' : ''}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {option.price ? (
                      <span className="getting-there-price">
                        {option.price.currency} {option.price.low}–{option.price.high}{' '}
                        <small>estimate · {option.price.basis}</small>
                      </span>
                    ) : null}
                  </div>
                  <div className="hotel-pick-actions">
                    {option.link ? (
                      <a
                        className="button secondary"
                        href={option.link}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {option.link_label}
                      </a>
                    ) : null}
                    {option.second_link ? (
                      <a href={option.second_link} target="_blank" rel="noopener noreferrer">
                        {option.second_label}
                      </a>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="flight-note">
            {route.options.length ? route.message : route.message || 'No travel options found.'}{' '}
            <button type="button" className="text-button" onClick={() => setOrigin('')}>
              Change
            </button>
          </p>
        </>
      ) : null}
    </section>
  );
}
