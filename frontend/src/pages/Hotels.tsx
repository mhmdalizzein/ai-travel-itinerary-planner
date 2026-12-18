import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Plan } from '../planner/model';
import { useHotelPicks, type Pick } from '../planner/hotel-picks';
import { usePlanner } from '../planner/context';
import { tripCities } from '../planner/cities';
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
  const stay = plan.planning?.preferences.stay;
  const area = bestArea(plan);
  const links = hotelLinks(plan, guests, area);
  const count = nights(plan.details.start_date, plan.details.end_date);
  const walks = stay
    ? plan.days
        .flatMap((day) => day.activities.map((a) => a.place))
        .filter(coordinates)
        .map((place) => stayLeg(stay, place))
    : [];
  const averageWalk = walks.length
    ? Math.round(walks.reduce((sum, leg) => sum + leg.minutes, 0) / walks.length)
    : 0;
  const anyTransit = walks.some((leg) => leg.transit);
  return (
    <PlanLayout section="hotels">
      <section className="flight-search hotel-search" aria-labelledby="hotels-title">
        <h2 id="hotels-title">Where to stay in {plan.details.destination.city_name}</h2>
        <p>
          {dateLabel(plan.details.start_date)} — {dateLabel(plan.details.end_date)} ·{' '}
          {count ? `${count} ${count === 1 ? 'night' : 'nights'}` : 'Day trip'}
        </p>

        {stay ? (
          <div className="stay-card">
            <span className="continue-label">Your hotel</span>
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

        {tripCities(plan).length > 1 ? (
          <div className="stay-cities">
            <h3>Hotels in your other cities</h3>
            <ul>
              {tripCities(plan)
                .slice(1)
                .map((c) => (
                  <li key={c.destination.destination_id}>
                    <strong>{c.destination.city_name}</strong>
                    <span>
                      {c.days} {c.days === 1 ? 'day' : 'days'} ·{' '}
                      {c.stay ? stayName(c.stay) : 'Hotel to choose'}
                    </span>
                  </li>
                ))}
            </ul>
            <p>Picked for your budget when the trip was built. Compare prices before you book.</p>
          </div>
        ) : null}

        {count ? <BudgetPicks plan={plan} guests={guests} stayLabel={stay?.label} /> : null}

        {area ? (
          <div className="stay-area">
            <h3>Best area for this plan</h3>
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

        <section className="flight-compare" aria-labelledby="hotel-compare-title">
          <h3 id="hotel-compare-title">Compare current prices</h3>
          {count ? (
            <>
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
              <p>
                Opens each site with {plan.details.destination.city_name}, your dates and guests
                filled in. Prices there are live; booking and payment happen on the site you choose.
              </p>
              <div className="compare-links">
                <a
                  className="button"
                  href={links.booking}
                  target="_blank"
                  rel="noopener noreferrer"
                >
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
              This trip starts and ends on the same day, so there’s no night to book.
            </p>
          )}
        </section>
        {!stay ? (
          <p className="flight-note">
            Booked already? Add it under “Where are you staying?” when you{' '}
            <Link to="/plan">plan the trip</Link>, and each day will start and end there.
          </p>
        ) : null}
      </section>
    </PlanLayout>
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
  guests,
  stayLabel,
}: {
  plan: Plan;
  guests: number;
  stayLabel?: string;
}) {
  const navigate = useNavigate();
  const { picks, error } = useHotelPicks(plan);

  return (
    <section
      className="hotel-picks"
      aria-labelledby="hotel-picks-title"
      aria-busy={!picks && !error}
    >
      <h3 id="hotel-picks-title">Picked for your budget</h3>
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
              ? `Your trip budget works out at about €${picks.daily_eur} a day, so these are ${picks.tier_label.toLowerCase()} picks: ${picks.about}.`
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
                  </div>
                  <div className="hotel-pick-actions">
                    <a
                      className="button secondary"
                      href={bookingFor(plan, pick, guests)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Check prices ↗
                    </a>
                    {pick.website ? (
                      <a href={pick.website} target="_blank" rel="noopener noreferrer nofollow">
                        Hotel website ↗
                      </a>
                    ) : null}
                    {stayLabel?.startsWith(pick.name) ? (
                      <span className="hotel-pick-chosen">✓ Your hotel</span>
                    ) : (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          navigate('/itinerary', {
                            state: { chatDraft: `I’m staying at ${pick.name}` },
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
