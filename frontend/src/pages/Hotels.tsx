import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import type { Plan } from '../planner/model';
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

        {count ? <BudgetPicks plan={plan} guests={guests} hasStay={Boolean(stay)} /> : null}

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

type Pick = {
  name: string;
  kind: string;
  stars: number | null;
  latitude: number;
  longitude: number;
  website: string;
  source: string;
  walk_minutes: number | null;
  matches: boolean;
};
type Picks = {
  tier: 'budget' | 'mid' | 'comfort';
  tier_label: string;
  about: string;
  daily_eur: number | null;
  picks: Pick[];
};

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
function BudgetPicks({ plan, guests, hasStay }: { plan: Plan; guests: number; hasStay: boolean }) {
  const { post } = useAuth();
  const send = useRef(post);
  send.current = post;
  const navigate = useNavigate();
  const [picks, setPicks] = useState<Picks | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    setPicks(null);
    setError('');
    send
      .current<Picks>('/hotels/pick', { plan }, abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return;
        if (!Array.isArray(result?.picks)) throw new Error('Hotel suggestions could not be read.');
        setPicks(result);
      })
      .catch((e: unknown) => {
        if (abort.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Hotel suggestions are unavailable right now.');
      });
    return () => abort.abort();
  }, [plan]);

  return (
    <section
      className="hotel-picks"
      aria-labelledby="hotel-picks-title"
      aria-busy={!picks && !error}
    >
      <h3 id="hotel-picks-title">Picked for your budget</h3>
      {error ? <p className="flight-note">{error}</p> : null}
      {!picks && !error ? <p className="flight-note">Finding hotels near your stops…</p> : null}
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
                      {pick.stars ? `${'★'.repeat(pick.stars)} ${pick.kind}` : pick.kind}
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
                    {!hasStay ? (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          navigate('/itinerary', {
                            state: { chatDraft: `I’m staying at ${pick.name}` },
                          })
                        }
                      >
                        Start my days here
                      </button>
                    ) : null}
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
