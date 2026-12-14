import { useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { dateLabel } from '../trips';
type Segment = {
  from: string;
  to: string;
  departure: string;
  arrival: string;
  carrier: string;
  operator: string;
  number: string;
};
type Results = {
  offers: { amount: string; currency: string; journeys: Segment[][]; expires_at: string }[];
  source: string;
  checked_at: string;
  live: boolean;
};
export function Flights() {
  const { plan } = usePlanner();
  const { post } = useAuth();
  const [arrival, setArrival] = useState('');
  const [available, setAvailable] = useState(false),
    [origin, setOrigin] = useState(''),
    [adults, setAdults] = useState(1),
    [roundTrip, setRoundTrip] = useState(true),
    [direct, setDirect] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [results, setResults] = useState<Results | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    request<{ available: boolean }>('/flights/status', { signal: abort.signal })
      .then((r) => setAvailable(r.available === true))
      .catch(() => {});
    return () => {
      abort.abort();
      controller.current?.abort();
    };
  }, []);
  // A changed search never keeps old offers under the new criteria.
  useEffect(() => {
    controller.current?.abort();
    setBusy(false);
    setResults(null);
    setError('');
  }, [origin, arrival, adults, roundTrip, direct, plan]);
  useEffect(() => {
    if (!results?.offers.length) return;
    const earliest = Math.min(...results.offers.map((o) => Date.parse(o.expires_at)));
    const timer = setTimeout(
      () => {
        setResults(null);
        setError('These offers expired. Search again for current fares.');
      },
      Math.max(0, earliest - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [results]);
  if (!plan) return <EmptyPlan />;
  const currentPlan = plan;
  const validOrigin = /^[A-Z]{3}$/.test(origin);
  const flightQuery = `Flights from ${origin} to ${plan.details.destination.city_name}, ${plan.details.destination.country_name ?? plan.details.destination.country_code} on ${plan.details.start_date}${roundTrip ? ` returning ${plan.details.end_date}` : ' one way'} for ${adults} ${adults === 1 ? 'adult' : 'adults'}${direct ? ' nonstop' : ''}`;
  const external = `https://www.google.com/travel/flights?q=${encodeURIComponent(flightQuery)}`;
  async function search() {
    if (busy || !available || !validOrigin) return;
    setError('');
    setResults(null);
    setBusy(true);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const r = await post<Results>(
        '/flights/search',
        {
          details: currentPlan.details,
          origin,
          adults,
          round_trip: roundTrip,
          non_stop: direct,
          ...(arrival ? { destination_code: arrival } : {}),
        },
        abort.signal,
      );
      if (abort.signal.aborted) return;
      if (
        !r ||
        r.live !== true ||
        r.source !== 'Duffel' ||
        !Array.isArray(r.offers) ||
        r.offers.length > 5 ||
        !Number.isFinite(Date.parse(r.checked_at)) ||
        r.offers.some(
          (o) =>
            !o ||
            typeof o.amount !== 'string' ||
            !/^[0-9]+(?:\.[0-9]{1,4})?$/.test(o.amount) ||
            !/^[A-Z]{3}$/.test(o.currency) ||
            !Number.isFinite(Date.parse(o.expires_at)) ||
            Date.parse(o.expires_at) <= Date.now() ||
            !Array.isArray(o.journeys) ||
            o.journeys.length < 1 ||
            o.journeys.length > 2 ||
            o.journeys.some(
              (j) =>
                !Array.isArray(j) ||
                j.length < 1 ||
                j.length > 4 ||
                j.some(
                  (s) =>
                    !s ||
                    [s.from, s.to, s.departure, s.arrival, s.carrier, s.operator, s.number].some(
                      (v) => typeof v !== 'string',
                    ),
                ),
            ),
        )
      )
        throw new Error('Flight offers could not be read. Please search again.');
      setResults(r);
    } catch (e) {
      if (!abort.signal.aborted)
        setError(e instanceof Error ? e.message : 'Flight search failed. Please try again.');
    } finally {
      if (controller.current === abort && !abort.signal.aborted) setBusy(false);
    }
  }
  return (
    <PlanLayout section="flights">
      <section className="flight-search" aria-labelledby="flights-title">
        <h2 id="flights-title">Flights to {plan.details.destination.city_name}</h2>
        <p>
          {dateLabel(plan.details.start_date)}
          {roundTrip ? ` — ${dateLabel(plan.details.end_date)}` : ''} · {plan.details.currency_code}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <div className="flight-fields">
            {available ? (
              <div className="field">
                <label htmlFor="flight-arrival">Arrival airport code</label>
                <input
                  id="flight-arrival"
                  maxLength={3}
                  value={arrival}
                  placeholder="e.g. GRX for Granada"
                  onChange={(e) => setArrival(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="flight-origin">Departure airport code</label>
              <input
                id="flight-origin"
                value={origin}
                maxLength={3}
                placeholder="e.g. BEY"
                autoCapitalize="characters"
                onChange={(e) => setOrigin(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                aria-describedby="flight-airport-hint"
              />
              <small id="flight-airport-hint">
                Three-letter airport or city code, such as BEY, LHR or PAR.
              </small>
            </div>
            <div className="field">
              <label htmlFor="flight-type">Journey</label>
              <select
                id="flight-type"
                value={roundTrip ? 'return' : 'oneway'}
                onChange={(e) => setRoundTrip(e.target.value === 'return')}
              >
                <option value="return">Return</option>
                <option value="oneway">One-way</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="flight-adults">Adults</label>
              <select
                id="flight-adults"
                value={adults}
                onChange={(e) => setAdults(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="flight-direct">
            <input type="checkbox" checked={direct} onChange={(e) => setDirect(e.target.checked)} />{' '}
            Nonstop only
          </label>
          <div className="action-row">
            {available ? (
              <button className="button" disabled={!validOrigin || busy}>
                {busy ? 'Checking current fares…' : 'Find flights'}
              </button>
            ) : null}
            {validOrigin ? (
              <a
                className={available ? 'text-link' : 'button'}
                href={external}
                target="_blank"
                rel="noopener noreferrer"
              >
                Search current flights ↗
              </a>
            ) : (
              <p>Enter your departure airport to search flights.</p>
            )}
          </div>
        </form>
        {!available ? (
          <p className="flight-note">
            In-app fares are not connected yet. Search current flights opens Google Flights with
            your route and dates.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="form-error">
            {error}
          </p>
        ) : null}
        {results ? (
          <section aria-label="Flight search results" aria-live="polite">
            <h3>{results.offers.length ? 'Current flight offers' : 'No offers found'}</h3>
            <p>
              Source: {results.source} · Checked{' '}
              {new Date(results.checked_at).toLocaleString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
              . Total for {adults} {adults === 1 ? 'adult' : 'adults'}.
            </p>
            {results.offers.map((offer, n) => (
              <article className="flight-offer" key={n}>
                <strong className="flight-price">
                  {offer.currency} {offer.amount}
                </strong>
                {offer.journeys.map((journey, j) => (
                  <div key={j}>
                    <h4>{j === 0 ? 'Outbound' : 'Return'}</h4>
                    {journey.map((leg, k) => (
                      <p key={k}>
                        <strong>
                          {leg.from} → {leg.to}
                        </strong>{' '}
                        · {leg.departure.replace('T', ' ')} — {leg.arrival.replace('T', ' ')} ·{' '}
                        {leg.carrier} {leg.number} · Operated by {leg.operator}
                      </p>
                    ))}
                    <p>
                      {journey.length === 1 ? 'Nonstop' : `${journey.length - 1} connection(s)`} ·
                      Airport-local times
                    </p>
                  </div>
                ))}
              </article>
            ))}
            <p className="flight-note">
              Fares and seats can change. Confirm the final price, baggage and conditions with the
              airline before paying. These results are not reservations. Fares use the provider
              currency shown, independently of your activity budget.
            </p>
          </section>
        ) : null}
      </section>
    </PlanLayout>
  );
}
