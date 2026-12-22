import { Link, NavLink } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePlanner } from './context';
import { today } from './live';
import { tripCities } from './cities';
import { isSample, allActivities, estimate, cents } from './model';
import { dateLabel, dayCount } from '../trips';
import { EmptyPlan } from './EmptyPlan';
import { TripCost } from './TripCost';
import { useAuth } from '../auth';
import { destinationMedia, destinationPhoto } from '../data/destinations';
import { useCityPhoto } from '../media/wiki';

export function PlanLayout({ children, section }: { children: ReactNode; section: string }) {
  const { plan, save, hasChanges, saving, workKept, saveError, removedOpen } = usePlanner();
  const { user } = useAuth();
  const [error, setError] = useState('');
  // Any city in the world gets a real photo on its banner, credited to where it comes from.
  const place = plan?.details.destination;
  const photo = useCityPhoto(
    place && !destinationMedia[place.destination_id] ? place.city_name : undefined,
    place?.latitude ?? null,
    place?.longitude ?? null,
  );
  // On narrow screens the tab row scrolls: bring the open section's tab into view.
  const tabs = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = tabs.current;
    const active = row?.querySelector<HTMLElement>('a.active');
    if (!row || !active) return;
    const left = active.getBoundingClientRect().left - row.getBoundingClientRect().left;
    if (left < 0 || left + active.offsetWidth > row.clientWidth)
      row.scrollLeft += left - (row.clientWidth - active.offsetWidth) / 2;
  }, [section]);
  if (!plan) return <EmptyPlan />;
  const total = estimate(allActivities(plan));
  const budget = cents(plan.details.budget_amount);
  // Going over the budget is allowed, but it is said plainly.
  const over = budget > 0 ? total.known - budget : 0;
  const destination = plan.details.destination;
  const country =
    destinationMedia[destination.destination_id]?.country ??
    destination.country_name ??
    destination.country_code;
  const days = dayCount(plan.details.start_date, plan.details.end_date) ?? plan.days.length;
  async function keep(copy = false) {
    try {
      await save(copy);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The trip could not be saved. Try again.');
    }
  }
  return (
    <section className="planner-page" data-section={section}>
      <Link className="back-link" to={user ? '/my-trips' : '/'}>
        {user ? '← My trips' : '← Home'}
      </Link>
      <div className="trip-summary-header">
        <div className="trip-cover">
          {destinationMedia[destination.destination_id] ? (
            <img
              src={destinationPhoto(destination.destination_id)}
              alt={`${destination.city_name}, ${country}`}
              width="960"
              height="653"
            />
          ) : photo ? (
            <img
              src={photo.src}
              alt={`${destination.city_name}, ${country}`}
              referrerPolicy="no-referrer"
              onError={(e) => (e.currentTarget.hidden = true)}
            />
          ) : null}
        </div>
        {photo && !destinationMedia[destination.destination_id] ? (
          <a className="photo-credit" href={photo.page} target="_blank" rel="noreferrer">
            Photo: {photo.credit}
          </a>
        ) : null}
        <div className="planner-heading">
          <div>
            <div className="trip-meta-line">
              <strong className="destination-label">
                {tripCities(plan).length > 1
                  ? tripCities(plan)
                      .map((c) => c.destination.city_name)
                      .join(' → ')
                  : `${destination.city_name}, ${country}`}
              </strong>
              {isSample(plan) ? <span className="sample-tag">Example</span> : null}
            </div>
            <h1>{plan.title}</h1>
            <p className="trip-dates">
              {dateLabel(plan.details.start_date)} – {dateLabel(plan.details.end_date)} · {days}{' '}
              {days === 1 ? 'day' : 'days'}
            </p>
            <TripCost plan={plan} over={over} />
          </div>
          <div className="save-control">
            {user && removedOpen ? (
              <p className="save-indicator" role="status" data-state="removed">
                Removed from your trips ·{' '}
                <button type="button" className="text-button" onClick={() => void keep()}>
                  Save again
                </button>
              </p>
            ) : user ? (
              <p
                className="save-indicator"
                role="status"
                data-state={saveError ? 'error' : saving || hasChanges ? 'saving' : 'saved'}
              >
                <span className="save-icon" aria-hidden="true">
                  <svg viewBox="0 0 16 16" width="16" height="16">
                    <circle className="save-ring" cx="8" cy="8" r="6.5" />
                    <path className="save-check" d="M4.8 8.3l2.1 2.1 4.3-4.6" />
                  </svg>
                </span>
                {saveError ? 'Not saved' : saving || hasChanges ? 'Saving…' : 'Saved'}
              </p>
            ) : (
              <Link className="save-signin" to="/login?next=itinerary">
                Sign in to save trip
              </Link>
            )}
          </div>
        </div>
        {/* The itinerary puts its day pills here, on the photo. */}
        {section === 'overview' ? <div className="banner-days" id="banner-days" /> : null}
      </div>
      {error || saveError ? (
        <div className="form-error" role="alert">
          <p>{error || saveError}</p>
          <div className="action-row">
            <button className="text-button" disabled={saving} onClick={() => void keep()}>
              Try again
            </button>
            <button className="text-button" disabled={saving} onClick={() => void keep(true)}>
              Save as a new copy
            </button>
            <Link className="text-link" to="/my-trips">
              View saved trips
            </Link>
          </div>
        </div>
      ) : null}
      {user && !workKept ? (
        <p className="storage-warning" role="status">
          Save your itinerary before refreshing or closing this tab.
        </p>
      ) : null}
      <nav className="plan-tabs" aria-label="Itinerary sections" ref={tabs}>
        {/* Live Trip Mode: only while the trip is happening. */}
        {today(plan).phase === 'during' || section === 'today' ? (
          <NavLink to="/today">Today</NavLink>
        ) : null}
        <NavLink end to="/itinerary">
          Itinerary
        </NavLink>
        <NavLink to="/budget">Costs</NavLink>
        <NavLink to="/flights">Flights</NavLink>
        <NavLink to="/hotels">Hotels</NavLink>
        <NavLink to="/packing">Packing</NavLink>
      </nav>
      {children}
    </section>
  );
}
