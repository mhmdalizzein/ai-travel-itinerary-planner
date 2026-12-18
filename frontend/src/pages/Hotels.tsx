import { useState } from 'react';
import { Glyph } from '../components/Icon';
import { useNavigate } from 'react-router-dom';
import type { Plan } from '../planner/model';
import { useHotelPicks, type Pick, hotelPriceText } from '../planner/hotel-picks';
import { usePlanner } from '../planner/context';
import { cityPlan, tripCities } from '../planner/cities';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { bestArea, hotelLinks, nights } from '../planner/hotels';
import { stayLeg, stayName } from '../planner/stay';
import { coordinates } from '../planner/model';
import { dateLabel } from '../trips';

export function Hotels() {
  const { plan } = usePlanner();
  const [guests, setGuests] = useState(2);
  if (!plan) return <EmptyPlan />;
  const cities = tripCities(plan);
  const multi = cities.length > 1;
  const count = nights(plan.details.start_date, plan.details.end_date);
  return (
    <PlanLayout section="hotels">
      <section className="flight-search hotel-search" aria-labelledby="hotels-title">
        <h2 id="hotels-title">
          {multi ? 'Where to stay' : `Where to stay in ${plan.details.destination.city_name}`}
        </h2>
        <p>
          {multi ? `${cities.map((c) => c.destination.city_name).join(' → ')} · ` : ''}
          {dateLabel(plan.details.start_date)} — {dateLabel(plan.details.end_date)} ·{' '}
          {count ? `${count} ${count === 1 ? 'night' : 'nights'}` : 'Day trip'}
        </p>
        {count ? (
          <div className="field hotel-guests">
            <label htmlFor="hotel-guests">Guests</label>
            <select
              id="hotel-guests"
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {multi ? (
          <nav className="stay-city-nav" aria-label="Cities on this trip">
            {cities.map((c) => (
              <a key={c.index} href={`#stay-city-${c.index}`}>
                {c.destination.city_name}
                <small>{c.stay ? stayName(c.stay) : 'Hotel to choose'}</small>
              </a>
            ))}
          </nav>
        ) : null}
        {cities.map((c) => (
          <CityStay key={c.index} plan={plan} city={c.index} guests={guests} multi={multi} />
        ))}
        {!plan.planning?.preferences.stay ? (
          <p className="flight-note">
            Booked already? Write “I’m staying at …” in the chat on the itinerary, and each day will
            start and end there.
          </p>
        ) : null}
      </section>
    </PlanLayout>
  );
}

/** Everything about staying in one city: the hotel, picks for the budget and booking sites. */
function CityStay({
  plan,
  city,
  guests,
  multi,
}: {
  plan: Plan;
  city: number;
  guests: number;
  multi: boolean;
}) {
  const { plan: part, firstDay } = cityPlan(plan, city);
  const Heading = multi ? 'h4' : 'h3';
  const name = part.details.destination.city_name;
  const stay = part.planning?.preferences.stay;
  const area = bestArea(part);
  const links = hotelLinks(part, guests, area);
  const count = nights(part.details.start_date, part.details.end_date);
  const walks = stay
    ? part.days
        .flatMap((day) => day.activities.map((a) => a.place))
        .filter(coordinates)
        .map((place) => stayLeg(stay, place))
    : [];
  const averageWalk = walks.length
    ? Math.round(walks.reduce((sum, leg) => sum + leg.minutes, 0) / walks.length)
    : 0;
  const anyTransit = walks.some((leg) => leg.transit);
  const body = (
    <>
      {stay ? (
        <div className="stay-card">
          <span className="continue-label">Your hotel{multi ? ` in ${name}` : ''}</span>
          <strong>{stayName(stay)}</strong>
          {stay.label !== stayName(stay) ? <p>{stay.label}</p> : null}
          {averageWalk ? (
            <p>
              Your stops are about {averageWalk} min from here on average
              {anyTransit ? ', on foot or by bus, train or taxi' : ' on foot'} (estimate).
            </p>
          ) : null}
        </div>
      ) : null}

      {count ? (
        <BudgetPicks
          plan={plan}
          part={part}
          city={city}
          firstDay={firstDay}
          multi={multi}
          guests={guests}
          stayLabel={stay?.label}
          Heading={Heading}
        />
      ) : null}

      {area && count ? (
        <div className="stay-area">
          <Heading>Best area{multi ? ` in ${name}` : ' for this plan'}</Heading>
          <p>
            Your mapped stops centre around <strong>{area.nearest}</strong>. Staying nearby keeps
            every day’s walks short.
          </p>
          {links.nearby ? (
            <a
              className="button secondary"
              href={links.nearby}
              target="_blank"
              rel="noopener noreferrer"
            >
              Hotels near {area.nearest} ↗
            </a>
          ) : null}
        </div>
      ) : null}

      <section className="flight-compare" aria-labelledby={`hotel-compare-title-${city}`}>
        <Heading id={`hotel-compare-title-${city}`}>
          Compare current prices{multi ? ` in ${name}` : ''}
        </Heading>
        {count ? (
          <>
            <p>
              Opens each site with {name}, {multi ? 'your nights there' : 'your dates'} and guests
              filled in. Prices there are live; booking and payment happen on the site you choose.
            </p>
            <div className="compare-links">
              <a className="button" href={links.booking} target="_blank" rel="noopener noreferrer">
                Booking.com ↗
              </a>
              <a
                className="button secondary"
                href={links.google}
                target="_blank"
                rel="noopener noreferrer"
              >
                Google Hotels ↗
              </a>
              <a
                className="button secondary"
                href={links.airbnb}
                target="_blank"
                rel="noopener noreferrer"
              >
                Airbnb ↗
              </a>
            </div>
          </>
        ) : (
          <p className="flight-note">
            {multi
              ? `You leave ${name} the same day, so there’s no night to book here.`
              : 'This trip starts and ends on the same day, so there’s no night to book.'}
          </p>
        )}
      </section>
    </>
  );
  if (!multi) return body;
  return (
    <section
      className="stay-city"
      id={`stay-city-${city}`}
      aria-labelledby={`stay-city-title-${city}`}
    >
      <header className="stay-city-head">
        <h3 id={`stay-city-title-${city}`}>{name}</h3>
        <p>
          {part.days.length > 1 ? 'Days' : 'Day'} {firstDay + 1}
          {part.days.length > 1 ? `–${firstDay + part.days.length}` : ''} ·{' '}
          {dateLabel(part.details.start_date)} — {dateLabel(part.details.end_date)} ·{' '}
          {count ? `${count} ${count === 1 ? 'night' : 'nights'}` : 'no night'}
        </p>
      </header>
      {body}
    </section>
  );
}

function bookingFor(plan: Plan, pick: Pick, guests: number) {
  const q = new URLSearchParams({
    ss: `${pick.name}, ${plan.details.destination.city_name}`,
    checkin: plan.details.start_date,
    checkout: plan.details.end_date,
    group_adults: String(guests),
    no_rooms: '1',
    group_children: '0',
  });
  return `https://www.booking.com/searchresults.html?${q}`;
}

/** Real hotels near the plan's stops, in the class the trip's budget points to. */
function BudgetPicks({
  plan,
  part,
  city,
  firstDay,
  multi,
  guests,
  stayLabel,
  Heading,
}: {
  plan: Plan;
  part: Plan;
  city: number;
  firstDay: number;
  multi: boolean;
  guests: number;
  stayLabel?: string;
  Heading: 'h3' | 'h4';
}) {
  const navigate = useNavigate();
  const { picks, error } = useHotelPicks(plan, true, city, true);
  const name = part.details.destination.city_name;

  return (
    <section
      className="hotel-picks"
      aria-labelledby={`hotel-picks-title-${city}`}
      aria-busy={!picks && !error}
    >
      <Heading id={`hotel-picks-title-${city}`}>
        Picked for your budget{multi ? ` in ${name}` : ''}
      </Heading>
      {error ? <p className="flight-note">{error}</p> : null}
      {!picks && !error ? (
        <>
          <p className="flight-note">Finding hotels near your stops…</p>
          <ul className="hotel-pick-list" aria-hidden="true">
            {[0, 1, 2].map((n) => (
              <li key={n} className="hotel-pick skeleton">
                <span className="skeleton-line" />
                <span className="skeleton-line short" />
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {picks ? (
        <>
          <p>
            {picks.daily_eur !== null
              ? `Your trip budget works out at about $${picks.daily_usd ?? Math.round(picks.daily_eur / 0.92)} a day, so these are ${picks.tier_label.toLowerCase()} picks: ${picks.about}.`
              : `These are ${picks.tier_label.toLowerCase()} picks: ${picks.about}.`}{' '}
            All are near the middle of your plan.
          </p>
          {picks.picks.length ? (
            <ol className="hotel-pick-list">
              {picks.picks.map((pick) => (
                <li key={pick.source || pick.name} className="hotel-pick">
                  <div>
                    <strong>{pick.name}</strong>
                    <span className="hotel-pick-meta">
                      {pick.stars ? (
                        <>
                          <span className="stars">{'★'.repeat(pick.stars)}</span> {pick.kind}
                        </>
                      ) : (
                        pick.kind
                      )}
                      {pick.walk_minutes
                        ? ` · about ${pick.walk_minutes} min walk to the middle of your plan (estimate)`
                        : ''}
                    </span>
                    {pick.price ? (
                      <span className="hotel-price">
                        <strong>{hotelPriceText(pick.price)}</strong>
                        <small>
                          Lowest on {pick.price.source} for your dates, taxes included. Can change
                          until you book.
                        </small>
                      </span>
                    ) : null}
                  </div>
                  <div className="hotel-pick-actions">
                    <a
                      className="button secondary"
                      href={pick.price?.link || bookingFor(part, pick, guests)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {pick.price ? 'See this price ↗' : 'Check prices ↗'}
                    </a>
                    {pick.website ? (
                      <a href={pick.website} target="_blank" rel="noopener noreferrer nofollow">
                        Hotel website ↗
                      </a>
                    ) : null}
                    {stayLabel?.startsWith(pick.name) ? (
                      <span className="hotel-pick-chosen">
                        <Glyph name="check" /> Your hotel
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          navigate(`/itinerary${multi ? `?day=${firstDay + 1}` : ''}`, {
                            state: {
                              chatDraft: `I’m staying at ${pick.name}${multi ? ` in ${name}` : ''}`,
                            },
                          })
                        }
                      >
                        {stayLabel ? 'Switch to this hotel' : 'Start my days here'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="flight-note">
              No listed hotels close to your stops. Try the sites below.
            </p>
          )}
          <p className="flight-note">
            Hotel details from OpenStreetMap. Prices and availability are on the booking site.
          </p>
        </>
      ) : null}
    </section>
  );
}
