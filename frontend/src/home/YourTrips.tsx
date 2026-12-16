import { Link, useNavigate } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { minutes, type Plan } from '../planner/model';
import { useSavedTripOpener } from '../planner/useSavedTripOpener';
import { dateLabel } from '../trips';
import { findDestination, photo } from './city-photos';

const dayMs = 86400000;

function todayIn(timeZone?: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minute: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

function daysUntil(date: string) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${date}T00:00:00`).getTime() - now.getTime()) / dayMs);
}

export type TripStatus = 'ongoing' | 'draft' | 'upcoming';

/** Trips worth showing on Home: happening now, the unsaved one being edited, and upcoming. */
export function homeTrips(plan: Plan | null, saved: Plan[]) {
  const rows: { trip: Plan; status: TripStatus; open: boolean }[] = [];
  const seen = new Set<string>();
  const add = (trip: Plan, open: boolean) => {
    if (seen.has(trip.id)) return;
    const end = daysUntil(trip.details.end_date);
    const start = daysUntil(trip.details.start_date);
    if (end < 0) return; // finished trips stay in My trips
    seen.add(trip.id);
    rows.push({
      trip,
      open,
      status: start <= 0 ? 'ongoing' : open && !trip.saved_at ? 'draft' : 'upcoming',
    });
  };
  if (plan) add(plan, true);
  for (const trip of saved) add(trip, plan?.id === trip.id);
  const order = { ongoing: 0, draft: 1, upcoming: 2 };
  return rows.sort(
    (a, b) =>
      order[a.status] - order[b.status] ||
      a.trip.details.start_date.localeCompare(b.trip.details.start_date),
  );
}

function TripPhoto({ city }: { city: string }) {
  const known = findDestination(city);
  return known ? (
    <img src={photo(known.slug)} alt="" loading="lazy" width="480" height="320" />
  ) : (
    <span className="trip-photo-empty" aria-hidden="true">
      {city.slice(0, 1)}
    </span>
  );
}

function statusLabel(status: TripStatus, trip: Plan) {
  if (status === 'ongoing') return 'Happening now';
  if (status === 'draft') return 'Not saved yet';
  const days = daysUntil(trip.details.start_date);
  return days === 1 ? 'Tomorrow' : `In ${days} days`;
}

/** Ongoing, unfinished and upcoming trips, with the next step for each. */
export function YourTrips({ rows }: { rows: ReturnType<typeof homeTrips> }) {
  const { saved } = usePlanner();
  const navigate = useNavigate();
  const { requestOpen, confirmation, error } = useSavedTripOpener();
  if (!rows.length) return null;
  return (
    <section className="home-block" aria-labelledby="your-trips-title">
      <div className="home-block-head">
        <h2 id="your-trips-title">Your trips</h2>
        {saved.length ? <Link to="/my-trips">All trips ({saved.length})</Link> : null}
      </div>
      <ul className="trip-cards">
        {rows.slice(0, 4).map(({ trip, status, open }) => {
          const go = (path: string) => (open ? navigate(path) : requestOpen(trip.id));
          return (
            <li key={trip.id} className="trip-card" data-status={status}>
              <div className="trip-card-photo">
                <TripPhoto city={trip.details.destination.city_name} />
                <span className="trip-status">{statusLabel(status, trip)}</span>
              </div>
              <div className="trip-card-body">
                <h3>{trip.details.destination.city_name}</h3>
                <p>
                  {dateLabel(trip.details.start_date)} – {dateLabel(trip.details.end_date)} ·{' '}
                  {trip.days.length} {trip.days.length === 1 ? 'day' : 'days'}
                </p>
                <div className="trip-card-actions">
                  <button type="button" className="button small" onClick={() => go('/itinerary')}>
                    {status === 'draft' ? 'Continue planning' : 'View itinerary'}
                  </button>
                  {open ? (
                    <Link className="button secondary small" to="/packing">
                      Packing list
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {confirmation}
    </section>
  );
}

/** For a trip happening now: what's next today and when to leave. */
export function TodayCard({ trip, open }: { trip: Plan; open: boolean }) {
  const navigate = useNavigate();
  const { requestOpen, confirmation } = useSavedTripOpener();
  const now = todayIn(trip.details.destination.timezone_name);
  const day = trip.days.find((d) => d.day_date === now.date);
  const index = day ? trip.days.indexOf(day) : -1;
  const next = day?.activities.find((a) => minutes(a.start_time) > now.minute);
  const leave = next ? minutes(next.start_time) - (next.travel_minutes_before ?? 0) - 5 : null;
  const clock = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return (
    <section className="today-card" aria-labelledby="today-title">
      <div>
        <span className="today-kicker">
          Today in {trip.details.destination.city_name}
          {index >= 0 ? ` · day ${index + 1} of ${trip.days.length}` : ''}
        </span>
        <h2 id="today-title">
          {next ? next.title : day ? 'Nothing else planned today' : 'Your trip is on'}
        </h2>
        {next ? (
          <p>
            Starts {next.start_time}
            {leave !== null && leave > now.minute
              ? ` · leave by ${clock(leave)}${next.travel_minutes_before ? ` (${next.travel_minutes_before} min on the way, estimate)` : ''}`
              : leave !== null
                ? ' · time to go'
                : ''}
          </p>
        ) : (
          <p>{day ? 'Enjoy the evening, or ask for a change to add something.' : ''}</p>
        )}
      </div>
      <button
        type="button"
        className="button"
        onClick={() => (open ? navigate('/itinerary') : requestOpen(trip.id))}
      >
        Open today’s plan
      </button>
      {confirmation}
    </section>
  );
}
