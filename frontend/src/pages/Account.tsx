import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { useSavedTripOpener } from '../planner/useSavedTripOpener';
import { Avatar } from '../components/Avatar';
import { Glyph } from '../components/Icon';
import { cityLabel, dateLabel } from '../trips';
import type { Plan } from '../planner/model';

const DAY = 86400000;

/** Whole days from today to a date (YYYY-MM-DD), in the traveller's own time zone. */
function daysUntil(date: string) {
  const today = new Date(new Date().toLocaleDateString('en-CA'));
  return Math.round((new Date(date).getTime() - today.getTime()) / DAY);
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 5
    ? 'Good evening'
    : hour < 12
      ? 'Good morning'
      : hour < 18
        ? 'Good afternoon'
        : 'Good evening';
}

export function Account() {
  const { user } = useAuth();
  const { saved } = usePlanner();
  const { requestOpen, confirmation, error } = useSavedTripOpener();
  if (!user) return null;
  const today = new Date().toLocaleDateString('en-CA');
  const ahead = saved
    .filter((trip) => trip.details.end_date >= today)
    .sort((a, b) => a.details.start_date.localeCompare(b.details.start_date));
  const next = ahead[0];
  const completed = saved.filter((trip) => trip.details.end_date < today).length;
  const days = saved.reduce((sum, trip) => sum + trip.days.length, 0);
  const first = user.full_name.split(/\s+/)[0] || user.full_name;
  const trips = [...saved]
    .sort((a, b) => b.details.start_date.localeCompare(a.details.start_date))
    .slice(0, 5);

  return (
    <section className="planner-page account-page">
      <header className="account-hero">
        <Link
          className="account-hero-photo"
          to="/account/settings"
          aria-label="Change your picture"
        >
          <Avatar user={user} size={64} />
        </Link>
        <div>
          <p className="account-hello">{greeting()},</p>
          <h1>Welcome back, {first}</h1>
        </div>
        <Link className="button secondary account-settings-link" to="/account/settings">
          <Glyph name="settings" />
          Settings
        </Link>
      </header>

      <div className="account-grid">
        {next ? (
          <NextTrip trip={next} onOpen={() => requestOpen(next.id)} />
        ) : (
          <div className="account-next account-next-empty">
            <p className="account-next-label">No trip planned yet</p>
            <h2>Where to next?</h2>
            <div className="action-row">
              <Link className="button" to="/plan">
                Plan a trip
              </Link>
              <Link className="button secondary" to="/guides">
                Browse guides
              </Link>
            </div>
          </div>
        )}
        <ul className="account-stats" aria-label="Your trips">
          <Stat value={saved.length} one="itinerary built" many="itineraries built" />
          <Stat value={ahead.length} one="trip ahead" many="trips ahead" />
          <Stat value={completed} one="trip completed" many="trips completed" />
          <Stat value={days} one="day planned" many="days planned" />
        </ul>
      </div>
      {error ? (
        <p role="alert" className="form-error">
          {error}
        </p>
      ) : null}

      {trips.length ? (
        <section className="account-trips" aria-labelledby="account-trips-title">
          <div className="account-trips-head">
            <h2 id="account-trips-title">Your trips</h2>
            <Link to="/my-trips">See all</Link>
          </div>
          <ul>
            {trips.map((trip) => {
              const done = trip.details.end_date < today;
              return (
                <li key={trip.id}>
                  <button type="button" onClick={() => requestOpen(trip.id)}>
                    <strong>{trip.title}</strong>
                    <span>
                      {cityLabel(trip.details.destination)} ·{' '}
                      {`${dateLabel(trip.details.start_date)} – ${dateLabel(trip.details.end_date)}`}
                    </span>
                    <em data-done={done || undefined}>{done ? 'Completed' : 'Upcoming'}</em>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {confirmation}
    </section>
  );
}

/** A number that counts up once from zero when the page opens (instantly with reduced motion). */
function useCountUp(target: number) {
  const [value, setValue] = useState(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches ? target : 0,
  );
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || target === 0) {
      setValue(target);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / 900);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

function Stat({ value, one, many }: { value: number; one: string; many: string }) {
  const shown = useCountUp(value);
  return (
    <li>
      <strong aria-hidden="true">{shown}</strong>
      <span className="visually-hidden">{value} </span>
      <span>{value === 1 ? one : many}</span>
    </li>
  );
}

function NextTrip({ trip, onOpen }: { trip: Plan; onOpen: () => void }) {
  const total = Math.max(1, trip.days.length);
  const until = daysUntil(trip.details.start_date);
  // Which day of the trip it is now (0 before it starts).
  const current = until > 0 ? 0 : Math.min(total, 1 - until);
  const count = useCountUp(until > 0 ? until : current);
  const [big, small] =
    until > 1
      ? [String(count), 'days to go']
      : until === 1
        ? ['1', 'day to go']
        : until === 0
          ? ['Today', 'you set off']
          : [`Day ${count}`, `of ${total}`];
  return (
    <article className="account-next" aria-labelledby="account-next-title">
      <p className="account-next-label">{current ? 'Happening now' : 'Your next trip'}</p>
      <p className="account-next-count">
        <strong>{big}</strong>
        <span>{small}</span>
      </p>
      <h2 id="account-next-title">{trip.title}</h2>
      <p className="account-next-meta">
        {cityLabel(trip.details.destination)} ·{' '}
        {`${dateLabel(trip.details.start_date)} – ${dateLabel(trip.details.end_date)}`}
      </p>
      {current ? (
        <div
          className="account-progress"
          role="progressbar"
          aria-label="Trip progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={current}
          style={{ '--progress': current / total } as CSSProperties}
        />
      ) : null}
      <button className="button" type="button" onClick={onOpen}>
        Open trip
      </button>
    </article>
  );
}
