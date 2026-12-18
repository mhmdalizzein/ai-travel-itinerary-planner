import { useEffect, useState } from 'react';
import { Glyph } from './Icon';
import { request } from '../api';
import type { Plan } from '../planner/model';
import { tripCities } from '../planner/cities';
import { dateLabel } from '../trips';
import { compareLinks } from '../pages/Flights';

type Leg = {
  from: string;
  to: string;
  fromCode: string;
  toCode: string;
  date: string;
  by: 'flight' | 'ground';
  label: string;
};

/** The day a trip moves to each later city, and whether that move is a flight. */
function moves(plan: Plan) {
  const cities = tripCities(plan);
  const out: { date: string; by: 'flight' | 'ground' }[] = [];
  let day = 0;
  for (const city of cities.slice(0, -1)) {
    day += city.days;
    const travel = plan.days[day]?.activities.find((a) =>
      a.activity_id.startsWith('frame-intercity-'),
    );
    out.push({
      date: plan.days[day]?.day_date ?? plan.details.end_date,
      by: travel?.title.startsWith('Fly to') ? 'flight' : 'ground',
    });
  }
  return out;
}

/**
 * Every journey of a trip through several cities: there, between the cities and home again,
 * each opened on a comparison site with its own date. Nothing here is a fare or a booking.
 */
export function TripLegs({
  plan,
  origin,
  originCode,
  firstAirport,
  adults,
  direct,
}: {
  plan: Plan;
  origin: string;
  originCode: string;
  firstAirport: string;
  adults: number;
  direct: boolean;
}) {
  const cities = tripCities(plan);
  const ids = cities.map((c) => c.destination.destination_id).join(',');
  const [airports, setAirports] = useState<Record<number, string>>({});
  // The closest main airport of each city, for comparison links that need a code.
  useEffect(() => {
    const abort = new AbortController();
    for (const id of ids.split(',').map(Number).filter(Boolean))
      request<{ airports: { code: string }[] }>(`/airports/near?destination_id=${id}`, {
        signal: abort.signal,
      })
        .then((r) => {
          const code = Array.isArray(r.airports) ? r.airports[0]?.code : undefined;
          if (!abort.signal.aborted && code && /^[A-Z]{3}$/.test(code))
            setAirports((current) => ({ ...current, [id]: code }));
        })
        .catch(() => undefined);
    return () => abort.abort();
  }, [ids]);
  if (cities.length < 2) return null;
  const code = (index: number) =>
    index === 0 && /^[A-Z]{3}$/.test(firstAirport)
      ? firstAirport
      : (airports[cities[index].destination.destination_id] ?? '');
  const home = origin.trim();
  const steps = moves(plan);
  const city = (name: string) => name.split(',')[0].trim().toLowerCase();
  const all: Leg[] = [
    {
      from: home,
      to: cities[0].destination.city_name,
      fromCode: originCode,
      toCode: code(0),
      date: plan.details.start_date,
      by: 'flight',
      label: 'Getting there',
    },
    ...steps.map((step, n) => ({
      from: cities[n].destination.city_name,
      to: cities[n + 1].destination.city_name,
      fromCode: code(n),
      toCode: code(n + 1),
      date: step.date,
      by: step.by,
      label: `Day ${plan.days.findIndex((d) => d.day_date === step.date) + 1}`,
    })),
    {
      from: cities[cities.length - 1].destination.city_name,
      to: home,
      fromCode: code(cities.length - 1),
      toCode: originCode,
      date: plan.details.end_date,
      by: 'flight',
      label: 'Going home',
    },
  ];
  // Living in the first (or last) city: no journey to or from it.
  const legs = all.filter((leg) => !(leg.from && leg.to && city(leg.from) === city(leg.to)));
  return (
    <section className="trip-legs" aria-labelledby="trip-legs-title">
      <h3 id="trip-legs-title">Every journey on this trip</h3>
      <p>
        Your trip ends in {cities[cities.length - 1].destination.city_name}, so a one-way ticket
        each way is often simpler than a return. Each link opens with that journey’s date filled in.
      </p>
      <ol>
        {legs.map((leg, n) => {
          const named = leg.from && leg.to;
          const links =
            leg.by === 'flight'
              ? compareLinks({
                  from: leg.fromCode,
                  to: leg.toCode,
                  start: leg.date,
                  end: '',
                  adults,
                  direct,
                })
              : null;
          const google =
            leg.by === 'flight'
              ? `https://www.google.com/travel/flights?q=${encodeURIComponent(
                  `Flights from ${leg.from} to ${leg.to} on ${leg.date} one way for ${adults} ${
                    adults === 1 ? 'adult' : 'adults'
                  }${direct ? ' nonstop' : ''}`,
                )}`
              : `https://www.google.com/maps/dir/?${new URLSearchParams({
                  api: '1',
                  origin: leg.from,
                  destination: leg.to,
                  travelmode: 'transit',
                })}`;
          return (
            <li key={n} className="trip-leg">
              <span className="trip-leg-icon" aria-hidden="true">
                <Glyph name={leg.by === 'flight' ? 'plane' : 'train'} />
              </span>
              <div>
                <p className="trip-leg-when">
                  {leg.label} · {dateLabel(leg.date)}
                </p>
                <strong>
                  {leg.from || 'Home'} → {leg.to || 'home'}
                </strong>
                <small>{leg.by === 'flight' ? 'Flight' : 'Train or coach'}</small>
              </div>
              {named ? (
                <div className="trip-leg-links">
                  <a href={google} target="_blank" rel="noopener noreferrer">
                    {leg.by === 'flight' ? 'Google Flights ↗' : 'Trains and coaches ↗'}
                  </a>
                  {links ? (
                    <>
                      <a href={links.kayak} target="_blank" rel="noopener noreferrer">
                        Kayak ↗
                      </a>
                      <a href={links.skyscanner} target="_blank" rel="noopener noreferrer">
                        Skyscanner ↗
                      </a>
                    </>
                  ) : null}
                </div>
              ) : (
                <small className="trip-leg-links">Enter where you’re flying from above.</small>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
