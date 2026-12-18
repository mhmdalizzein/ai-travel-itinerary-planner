import { useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { dateLabel } from '../trips';
import { tripCities } from '../planner/cities';
import { TripLegs } from '../components/TripLegs';
type Segment = {
  from: string;
  to: string;
  departure: string;
  arrival: string;
  carrier: string;
  operator: string;
  number: string;
};
type Airport = {
  code: string;
  name: string;
  city: string;
  country_code: string;
  distance_km?: number;
};
type Results = {
  offers: { amount: string; currency: string; journeys: Segment[][]; expires_at?: string }[];
  source: string;
  checked_at: string;
  live: boolean;
  /** Google Flights: the price covers the round trip; return times are on Google. */
  round_trip?: boolean;
  link?: string;
};
/** Search pages on comparison sites, prefilled; only built from validated airport codes. */
export function compareLinks(trip: {
  from: string;
  to: string;
  start: string;
  end: string;
  adults: number;
  direct: boolean;
}) {
  if (!/^[A-Z]{3}$/.test(trip.from) || !/^[A-Z]{3}$/.test(trip.to)) return null;
  const short = (date: string) => date.slice(2).replaceAll('-', '');
  const kayakDates = trip.end ? `${trip.start}/${trip.end}` : trip.start;
  const skyDates = trip.end ? `${short(trip.start)}/${short(trip.end)}` : short(trip.start);
  return {
    kayak: `https://www.kayak.com/flights/${trip.from}-${trip.to}/${kayakDates}/${trip.adults}adults${trip.direct ? '?fs=stops=0' : ''}`,
    skyscanner: `https://www.skyscanner.net/transport/flights/${trip.from.toLowerCase()}/${trip.to.toLowerCase()}/${skyDates}/?adultsv2=${trip.adults}${trip.direct ? '&preferdirects=true' : ''}`,
  };
}

export function Flights() {
  const { plan } = usePlanner();
  const { post } = useAuth();
  const [arrival, setArrival] = useState('');
  const [available, setAvailable] = useState(false),
    // Starts from where the traveller said they set off; they still pick the airport.
    [origin, setOrigin] = useState(
      () => plan?.planning?.preferences.origin?.split(',')[0]?.trim().slice(0, 60) ?? '',
    ),
    [adults, setAdults] = useState(1),
    // A trip through several cities ends somewhere else: one-way tickets fit it better.
    [roundTrip, setRoundTrip] = useState(() => !plan || tripCities(plan).length < 2),
    [direct, setDirect] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [results, setResults] = useState<Results | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [nearby, setNearby] = useState<Airport[]>([]);
  const [suggestions, setSuggestions] = useState<Airport[]>([]);
  const destinationId = plan?.details.destination.destination_id ?? 0;
  // Airports a traveller would fly into; the closest main one is preselected.
  useEffect(() => {
    if (!destinationId) return;
    const abort = new AbortController();
    request<{ airports: Airport[] }>(`/airports/near?destination_id=${destinationId}`, {
      signal: abort.signal,
    })
      .then((r) => {
        if (abort.signal.aborted || !Array.isArray(r.airports)) return;
        setNearby(r.airports);
        if (r.airports[0]) setArrival((current) => current || r.airports[0].code);
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [destinationId]);
  // Suggest airports while the traveller types a city, name or code.
  useEffect(() => {
    const text = origin.trim();
    setSuggestions([]);
    if (text.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      request<{ airports: Airport[] }>(`/airports?${new URLSearchParams({ q: text })}`, {
        signal: abort.signal,
      })
        .then((r) => {
          if (abort.signal.aborted || !Array.isArray(r.airports)) return;
          // A typed code that already matches needs no list.
          setSuggestions(r.airports.length === 1 && r.airports[0].code === text ? [] : r.airports);
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [origin]);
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
    // Google Flights prices carry no expiry; a provider offer that expires is cleared.
    const expiring = results.offers
      .filter((o) => o.expires_at)
      .map((o) => Date.parse(o.expires_at!));
    if (!expiring.length) return;
    const earliest = Math.min(...expiring);
    const timer = setTimeout(
      () => {
        setResults(null);
        setError('These offers expired. Search again for current fares.');
      },
      Math.max(0, earliest - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [results]);
  // Opening the tab shows current fares from where the traveller said they set off, once.
  const searchNow = useRef<() => void>(() => undefined);
  const searchedOnOpen = useRef(false);
  const savedOrigin = useRef(origin);
  useEffect(() => {
    const text = origin.trim();
    // Only the city saved with the trip; a city the traveller types waits for Find flights.
    if (!text || origin !== savedOrigin.current) searchedOnOpen.current = true;
    const code = /^[A-Z]{3}$/.test(text) ? text : suggestions[0]?.code;
    if (searchedOnOpen.current || !available || !code || !arrival) return;
    searchedOnOpen.current = true;
    searchNow.current();
  }, [available, origin, suggestions, arrival]);
  if (!plan) return <EmptyPlan />;
  const currentPlan = plan;
  const originText = origin.trim();
  // A typed city flies from its main airport (Beirut -> BEY), found as the traveller types.
  const originCode = /^[A-Z]{3}$/.test(originText) ? originText : (suggestions[0]?.code ?? '');
  const validOrigin = /^[A-Z]{3}$/.test(originCode);
  const canCompare = originText.length >= 2;
  const destinationCode = /^[A-Z]{3}$/.test(arrival) ? arrival : '';
  const links = compareLinks({
    from: /^[A-Z]{3}$/.test(originText) ? originText : (suggestions[0]?.code ?? originText),
    to: destinationCode,
    start: plan.details.start_date,
    end: roundTrip ? plan.details.end_date : '',
    adults,
    direct,
  });
  const flightQuery = `Flights from ${originText} to ${plan.details.destination.city_name}, ${plan.details.destination.country_name ?? plan.details.destination.country_code} on ${plan.details.start_date}${roundTrip ? ` returning ${plan.details.end_date}` : ' one way'} for ${adults} ${adults === 1 ? 'adult' : 'adults'}${direct ? ' nonstop' : ''}`;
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
          origin: originCode,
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
        !['Duffel', 'Google Flights'].includes(r.source) ||
        !Array.isArray(r.offers) ||
        r.offers.length > 5 ||
        !Number.isFinite(Date.parse(r.checked_at)) ||
        r.offers.some(
          (o) =>
            !o ||
            typeof o.amount !== 'string' ||
            !/^[0-9]+(?:\.[0-9]{1,4})?$/.test(o.amount) ||
            !/^[A-Z]{3}$/.test(o.currency) ||
            (o.expires_at !== undefined &&
              (!Number.isFinite(Date.parse(o.expires_at)) ||
                Date.parse(o.expires_at) <= Date.now())) ||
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
  searchNow.current = () => void search();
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
            <div className="field">
              <label htmlFor="flight-origin">Flying from</label>
              <input
                id="flight-origin"
                value={origin}
                maxLength={60}
                placeholder="City or airport code, e.g. Beirut or BEY"
                autoComplete="off"
                onChange={(e) => {
                  const value = e.target.value.replace(/[<>]/g, '');
                  setOrigin(/^[a-z]{3}$/i.test(value) ? value.toUpperCase() : value);
                }}
                aria-describedby="flight-airport-hint"
              />
              <small id="flight-airport-hint">Type your city, then pick its airport.</small>
              {suggestions.length ? (
                <div className="airport-choices" role="group" aria-label="Airports to fly from">
                  {suggestions.map((a) => (
                    <button
                      key={a.code}
                      type="button"
                      className="chip"
                      onClick={() => {
                        setOrigin(a.code);
                        setSuggestions([]);
                      }}
                    >
                      <b>{a.code}</b> {a.city ? `${a.city} · ` : ''}
                      {a.name}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="flight-arrival">Arriving at</label>
              <input
                id="flight-arrival"
                maxLength={3}
                value={arrival}
                placeholder="Airport code, optional"
                autoCapitalize="characters"
                onChange={(e) => setArrival(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
              />
              {nearby.length ? (
                <div
                  className="airport-choices"
                  role="group"
                  aria-label={`Airports near ${plan.details.destination.city_name}`}
                >
                  {nearby.map((a) => (
                    <button
                      key={a.code}
                      type="button"
                      className="chip"
                      aria-pressed={arrival === a.code}
                      title={a.name}
                      onClick={() => setArrival(a.code)}
                    >
                      <b>{a.code}</b> {a.distance_km !== undefined ? `${a.distance_km} km` : ''}
                    </button>
                  ))}
                </div>
              ) : null}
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
          {available ? (
            <div className="action-row">
              <button className="button" disabled={!validOrigin || busy}>
                {busy ? 'Checking current fares…' : 'Find flights'}
              </button>
            </div>
          ) : null}
        </form>
        <section className="flight-compare" aria-labelledby="compare-title">
          <h3 id="compare-title">Compare current prices</h3>
          {canCompare ? (
            <>
              <p>
                Opens each site with your route, dates and travellers filled in. Prices there are
                live; booking and payment happen on the site you choose.
              </p>
              <div className="compare-links">
                <a className="button" href={external} target="_blank" rel="noopener noreferrer">
                  Google Flights ↗
                </a>
                {links ? (
                  <>
                    <a
                      className="button secondary"
                      href={links.kayak}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Kayak ↗
                    </a>
                    <a
                      className="button secondary"
                      href={links.skyscanner}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Skyscanner ↗
                    </a>
                  </>
                ) : null}
              </div>
              {!links ? (
                <p className="flight-note">
                  Pick your departure airport to compare on Kayak and Skyscanner too.
                </p>
              ) : null}
            </>
          ) : (
            <p className="flight-note">Enter where you’re flying from to compare prices.</p>
          )}
        </section>
        <TripLegs
          plan={plan}
          origin={originText}
          // A typed city uses its main airport (the first suggestion) for the comparison links.
          originCode={originCode}
          firstAirport={destinationCode}
          adults={adults}
          direct={direct}
        />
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
              . Total for {adults} {adults === 1 ? 'adult' : 'adults'}
              {results.round_trip ? ', return flight included' : ''}.
            </p>
            {results.round_trip && results.link ? (
              <p className="flight-note">
                These are the outbound flights; each price covers the whole round trip.{' '}
                <a href={results.link} target="_blank" rel="noopener noreferrer">
                  Choose the return flight on Google Flights ↗
                </a>
              </p>
            ) : null}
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
