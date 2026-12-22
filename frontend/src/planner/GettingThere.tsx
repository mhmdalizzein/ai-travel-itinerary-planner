import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Glyph } from '../components/Icon';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { usePlanner } from './context';
import type { Plan } from './model';

export type Offer = {
  price: string;
  currency: string;
  airlines: string[];
  stops: number;
  via: string[];
  minutes: number;
  depart: string;
  arrive: string;
  arrive_day: string;
  from: string;
  to: string;
  flights: string[];
};
export type Fares = {
  offers: Offer[];
  round_trip: boolean;
  link: string;
  checked: string;
  source: string;
};
export type Option = {
  mode: 'taxi' | 'bus_train' | 'flight';
  fares?: Fares | null;
  title: string;
  airports: string;
  minutes: number | null;
  price: { low: number; high: number; currency: string; basis: string } | null;
  link: string;
  link_label: string;
  second_link: string;
  second_label: string;
};
export type Route = {
  origin: string;
  distance_km: number | null;
  same_country: boolean;
  options: Option[];
  /** A trip through several cities: the way home from the last one. */
  home?: { from: string; options: Option[] } | null;
  message: string;
};

const icons = {
  taxi: <Glyph name="car" />,
  bus_train: <Glyph name="train" />,
  flight: <Glyph name="plane" />,
};
const cache = new Map<string, Promise<Route>>();

export function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

/** The ways from the traveller's city to the trip, fetched once and shared by every view. */
export function useGettingThere(plan: Plan) {
  const { post } = useAuth();
  const { setPlan } = usePlanner();
  const send = useRef(post);
  send.current = post;
  const origin = plan.planning?.preferences.origin?.trim() ?? '';
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState<string[]>([]);
  const key = JSON.stringify([
    origin,
    plan.details.destination.latitude,
    plan.details.destination.longitude,
    plan.details.start_date,
    plan.details.end_date,
    plan.details.currency_code,
    plan.planning?.preferences.cities?.map((c) => c.destination.destination_id),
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
  return { origin, route, error, choices, setOrigin };
}

/** Flights, trains, buses or a taxi from where the traveller lives to the trip. */
export function GettingThere({ plan }: { plan: Plan }) {
  const { origin, route, error, choices, setOrigin } = useGettingThere(plan);
  const [typed, setTyped] = useState('');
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
          {route.options.length ? <OptionList options={route.options} /> : null}
          {route.options.length ? <BookedTimes plan={plan} route={route} /> : null}
          {route.home?.options.length ? (
            <div className="getting-home">
              <h3>Going home from {route.home.from}</h3>
              <p className="flight-note">
                Your trip ends in {route.home.from}, so these are one-way, on your last day.
              </p>
              <OptionList options={route.home.options} />
            </div>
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

type Journey = NonNullable<NonNullable<Plan['planning']>['preferences']['journey']>;

/** Already booked? Day 1 starts when you arrive and the last day ends when you leave. */
function BookedTimes({ plan, route }: { plan: Plan; route: Route }) {
  const { post } = useAuth();
  const { setPlan } = usePlanner();
  const saved = plan.planning?.preferences.journey;
  const flight = route.options.find((o) => o.mode === 'flight');
  const ground = route.options.find((o) => o.mode !== 'flight');
  const ports =
    flight?.airports
      .split('→')[1]
      ?.split('/')
      .map((c) => c.trim())
      .filter(Boolean) ?? [];
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState<Journey['by']>(saved?.by ?? (flight ? 'flight' : 'ground'));
  const [airport, setAirport] = useState(saved?.airport || ports[0] || '');
  const [arrive, setArrive] = useState(saved?.arrive ?? '');
  const [depart, setDepart] = useState(saved?.depart ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{
    plan: Plan;
    removed: { day: number; title: string }[];
  } | null>(null);
  const last = plan.days.length;

  async function fit(times: { arrive: string; depart: string }) {
    setBusy(true);
    setError('');
    try {
      const journey: Journey = {
        ...times,
        by,
        airport: by === 'flight' ? airport : '',
        minutes: by === 'ground' ? (ground?.minutes ?? 0) : 0,
        abroad: !route.same_country,
      };
      setPreview(await post('/journey', { plan, journey }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The times could not be fitted right now.');
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!arrive && !depart) {
      setError('Enter when you arrive, when you leave, or both.');
      return;
    }
    void fit({ arrive, depart });
  }

  if (preview)
    return (
      <div
        className="booked-times"
        role="region"
        aria-label="Proposed change to your first and last day"
      >
        <p>
          <strong>
            {preview.plan.planning?.preferences.journey
              ? 'Your first and last day will follow your booked times.'
              : 'Your first and last day will go back to normal.'}
          </strong>
        </p>
        {preview.removed.length ? (
          <p>
            No longer fits: {preview.removed.map((r) => `${r.title} (day ${r.day})`).join(', ')}.
          </p>
        ) : (
          <p>Every planned visit still fits.</p>
        )}
        <div className="hotel-pick-actions">
          <button
            type="button"
            className="button"
            onClick={() => {
              setPlan(preview.plan);
              setPreview(null);
              setOpen(false);
            }}
          >
            Apply
          </button>
          <button type="button" className="button secondary" onClick={() => setPreview(null)}>
            Cancel
          </button>
        </div>
      </div>
    );

  if (saved && !open)
    return (
      <p className="booked-times">
        Booked: {saved.arrive ? `arriving ${saved.arrive} on day 1` : ''}
        {saved.arrive && saved.depart ? ' · ' : ''}
        {saved.depart ? `leaving ${saved.depart} on day ${last}` : ''}
        {saved.by === 'flight' && saved.airport ? ` (${saved.airport})` : ''}.{' '}
        <button type="button" className="text-button" onClick={() => setOpen(true)}>
          Change times
        </button>{' '}
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => void fit({ arrive: '', depart: '' })}
        >
          Remove times
        </button>
        {error ? <span role="alert"> {error}</span> : null}
      </p>
    );

  if (!open)
    return (
      <p className="booked-times">
        <button type="button" className="text-button" onClick={() => setOpen(true)}>
          Already booked? Fit day 1 and day {last} to your times
        </button>
      </p>
    );

  return (
    <form className="booked-times" onSubmit={submit} aria-label="Your booked times">
      <fieldset>
        <legend>How are you getting there?</legend>
        {flight ? (
          <label>
            <input
              type="radio"
              name="booked-by"
              checked={by === 'flight'}
              onChange={() => setBy('flight')}
            />{' '}
            Flight
          </label>
        ) : null}
        {ground ? (
          <label>
            <input
              type="radio"
              name="booked-by"
              checked={by === 'ground'}
              onChange={() => setBy('ground')}
            />{' '}
            Train, bus or taxi
          </label>
        ) : null}
      </fieldset>
      {by === 'flight' && ports.length > 1 ? (
        <label>
          Landing airport{' '}
          <select value={airport} onChange={(e) => setAirport(e.target.value)}>
            {ports.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
      ) : null}
      <label>
        {by === 'flight' ? 'Landing time' : 'Arrival time'} on day 1{' '}
        <input type="time" value={arrive} onChange={(e) => setArrive(e.target.value)} />
      </label>
      <label>
        {by === 'flight' ? 'Return flight departs' : 'Leaving time'} on day {last}{' '}
        <input type="time" value={depart} onChange={(e) => setDepart(e.target.value)} />
      </label>
      <div className="hotel-pick-actions">
        <button className="button secondary" type="submit" disabled={busy}>
          {busy ? 'Fitting your days…' : 'Fit my days to these times'}
        </button>
        <button type="button" className="text-button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function checkedOn(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Real fares for the trip's dates, as Google Flights showed them. Nothing is booked. */
function FareList({ fares }: { fares: Fares }) {
  return (
    <div className="fare-list">
      <ol>
        {fares.offers.map((offer, n) => (
          <li key={n} className="fare">
            <strong className="fare-price">
              {offer.currency} {Number(offer.price).toLocaleString('en-US')}
            </strong>
            <span>
              {n === 0 ? <em className="fare-tag">Cheapest</em> : null}
              {n === 1 && offer.minutes < fares.offers[0].minutes ? (
                <em className="fare-tag">Fastest</em>
              ) : null}
              {offer.airlines.join(' + ')} · {offer.from} {offer.depart} → {offer.to} {offer.arrive}
            </span>
            <small>
              {offer.stops === 0
                ? 'Direct'
                : `${offer.stops} ${offer.stops === 1 ? 'stop' : 'stops'}${offer.via.length ? ` via ${offer.via.join(', ')}` : ''}`}{' '}
              · {duration(offer.minutes)}
              {offer.flights.length ? ` · ${offer.flights.join(', ')}` : ''}
            </small>
          </li>
        ))}
      </ol>
      <p className="fare-note">
        {fares.round_trip ? 'Round trip' : 'One way'}, per person, on {fares.source} (checked{' '}
        {checkedOn(fares.checked)}).
      </p>
    </div>
  );
}

function OptionList({ options }: { options: Option[] }) {
  return (
    <ul className="getting-there-list">
      {options.map((option) => (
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
            {option.fares ? <FareList fares={option.fares} /> : null}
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
                href={option.fares?.link || option.link}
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
  );
}
