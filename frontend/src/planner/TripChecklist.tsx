import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Plan } from './model';
import { tripCities } from './cities';
import { stayName } from './stay';
import { nights } from './hotels';
import { useHotelPicks } from './hotel-picks';
import { duration, useGettingThere, type Offer, type Option } from './GettingThere';

const money = (currency: string, value: string | number) =>
  `${currency} ${Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const stopsText = (offer: Offer) =>
  offer.stops === 0 ? 'Direct' : `${offer.stops} ${offer.stops === 1 ? 'stop' : 'stops'}`;

/** The cheapest real fare of a set of options, or the plain best option when there is none. */
function best(options: Option[] | undefined) {
  const flight = options?.find((o) => o.mode === 'flight');
  const offer = flight?.fares?.offers[0];
  return { flight, offer, other: options?.find((o) => o.mode !== 'flight') };
}

/**
 * The trip at a glance, right under the banner: how you get there and back with a real fare,
 * and where you sleep with a real price. Each card says what it is and
 * opens the page where it can be compared or changed.
 */
export function TripChecklist({ plan }: { plan: Plan }) {
  const stay = plan.planning?.preferences.stay;
  const count = nights(plan.details.start_date, plan.details.end_date);
  const city = plan.details.destination.city_name;
  const cities = tripCities(plan);
  const { picks } = useHotelPicks(plan, count > 0);
  const top = picks?.picks[0];
  const { origin, route, error, choices, setOrigin } = useGettingThere(plan);
  const waiting = !!origin && !route && !error;
  const there = best(route?.options);
  const home = best(route?.home?.options);

  return (
    <section className="trip-checklist trip-overview" aria-label="Before you go">
      <div className="overview-card" data-kind="flight" aria-busy={waiting || undefined}>
        <span className="overview-label">Flights</span>
        {there.offer ? (
          <Link className="overview-main" to="/flights">
            <strong className="overview-title">
              {route?.origin?.split(',')[0]} → {city}
            </strong>
            <span className="overview-price">
              {money(there.offer.currency, there.offer.price)}
              <small>
                {' '}
                {there.flight?.fares?.round_trip ? 'round trip' : 'one way'}, per person
              </small>
            </span>
            <span className="overview-detail">
              {there.offer.airlines.join(' + ')} · {stopsText(there.offer)} ·{' '}
              {duration(there.offer.minutes)} · leaves {there.offer.from} {there.offer.depart}
            </span>
          </Link>
        ) : there.other?.price ? (
          <Link className="overview-main" to="/flights">
            <strong className="overview-title">{there.other.title}</strong>
            <span className="overview-price">
              {there.other.price.currency} {there.other.price.low}–{there.other.price.high}
            </span>
            <span className="overview-detail">
              {there.other.minutes ? `About ${duration(there.other.minutes)}` : ''}
            </span>
          </Link>
        ) : waiting ? (
          <div className="overview-main" aria-live="polite">
            <strong className="overview-title">
              {origin.split(',')[0].replace(/^./, (c) => c.toUpperCase())} → {city}
            </strong>
            <span className="overview-loading" aria-hidden="true" />
            <span className="overview-detail">Checking today’s fares…</span>
          </div>
        ) : error ? (
          <div className="overview-main" role="alert">
            <strong className="overview-title">{error}</strong>
            {choices.length ? (
              <div className="overview-asks" role="group" aria-label="Matching places">
                {choices.map((choice) => (
                  <button key={choice} type="button" onClick={() => setOrigin(choice)}>
                    {choice}
                  </button>
                ))}
              </div>
            ) : (
              <FromForm onSet={setOrigin} />
            )}
          </div>
        ) : !origin ? (
          <div className="overview-main">
            <strong className="overview-title">Where are you leaving from?</strong>
            <FromForm onSet={setOrigin} />
          </div>
        ) : there.flight ? (
          <div className="overview-main">
            <strong className="overview-title">{there.flight.title}</strong>
            <span className="overview-detail">
              No fares came back for these dates.{' '}
              <a href={there.flight.link} target="_blank" rel="noopener noreferrer">
                Live fares on Google Flights ↗
              </a>
            </span>
          </div>
        ) : (
          <div className="overview-main">
            <strong className="overview-title">{route?.message || `Getting to ${city}`}</strong>
          </div>
        )}
        {home.offer ? (
          <p className="overview-extra">
            Home from {route?.home?.from}:{' '}
            <strong>{money(home.offer.currency, home.offer.price)}</strong> ·{' '}
            {home.offer.airlines.join(' + ')} · {stopsText(home.offer)}
          </p>
        ) : null}
        {there.offer || there.flight ? (
          <Link className="overview-action" to="/flights">
            Compare all flights
          </Link>
        ) : null}
      </div>

      <div className="overview-card" data-kind="stay" data-done={stay ? 'true' : undefined}>
        <Link className="overview-main" to="/hotels">
          <span className="overview-label">Place to stay</span>
          {stay ? (
            <>
              <strong className="overview-title">{stayName(stay)}</strong>
              {picks?.stay_price ? (
                <span className="overview-price">
                  {money(picks.stay_price.currency, picks.stay_price.per_night)}
                  <small>
                    {' '}
                    a night · {money(picks.stay_price.currency, picks.stay_price.total)} in all
                  </small>
                </span>
              ) : null}
              <span className="overview-detail">
                {cities.length > 1
                  ? `In ${city}; ${cities
                      .slice(1)
                      .map((c) =>
                        c.stay ? `${stayName(c.stay)} in ${c.destination.city_name}` : '',
                      )
                      .filter(Boolean)
                      .join(', ')}`
                  : 'Each day starts and ends here'}
              </span>
            </>
          ) : !count ? (
            <strong className="overview-title">Day trip: no night to book</strong>
          ) : top ? (
            <>
              <strong className="overview-title">
                {top.matches ? `${picks!.tier_label} pick` : 'Suggested'}: {top.name}
                {top.stars ? ` ${'★'.repeat(top.stars)}` : ''}
              </strong>
              {top.price ? (
                <span className="overview-price">
                  {money(top.price.currency, top.price.per_night)}
                  <small>
                    {' '}
                    a night · {money(top.price.currency, top.price.total)} for {top.price.nights}{' '}
                    {top.price.nights === 1 ? 'night' : 'nights'}
                  </small>
                </span>
              ) : null}
              <span className="overview-detail">
                {top.walk_minutes != null
                  ? `About ${top.walk_minutes} min walk to your stops · `
                  : ''}
                {count} {count === 1 ? 'night' : 'nights'}
              </span>
            </>
          ) : (
            <strong className="overview-title">
              {count} {count === 1 ? 'night' : 'nights'} · best area and prices
            </strong>
          )}
        </Link>
        {!stay && top?.website ? (
          <p className="overview-extra">
            <a href={top.website} target="_blank" rel="noopener noreferrer">
              {top.name} website ↗
            </a>
          </p>
        ) : null}
        <Link className="overview-action" to="/hotels">
          {stay ? 'Change where you stay' : 'Compare hotels'}
        </Link>
      </div>
    </section>
  );
}

/** The one question the flight card may need: where the traveller leaves from. */
function FromForm({ onSet }: { onSet: (value: string) => void }) {
  const [typed, setTyped] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (typed.trim().length >= 2) onSet(typed.trim().slice(0, 150));
  }
  return (
    <form className="overview-from" onSubmit={submit}>
      <label className="visually-hidden" htmlFor="overview-from">
        City you are leaving from
      </label>
      <input
        id="overview-from"
        value={typed}
        maxLength={150}
        placeholder="City, e.g. Beirut"
        autoComplete="address-level2"
        onChange={(e) => setTyped(e.target.value)}
      />
      <button className="button small" type="submit">
        Find flights
      </button>
    </form>
  );
}
