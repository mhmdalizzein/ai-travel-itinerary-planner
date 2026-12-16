import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { bestArea, hotelLinks, nights } from '../planner/hotels';
import { stayName, walkMinutes } from '../planner/stay';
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
        .map((place) => walkMinutes(stay, place))
    : [];
  const averageWalk = walks.length
    ? Math.round(walks.reduce((sum, m) => sum + m, 0) / walks.length)
    : 0;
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
            <span className="continue-label">Your place to stay</span>
            <strong>{stayName(stay)}</strong>
            <p>{stay.label}</p>
            {averageWalk ? (
              <p>Your stops are about {averageWalk} min on foot from here on average (estimate).</p>
            ) : null}
          </div>
        ) : null}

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
