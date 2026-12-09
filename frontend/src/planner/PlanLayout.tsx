import { Link, NavLink } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { usePlanner } from './context';
import { isSample, unplannedDays } from './model';
import { dateLabel } from '../trips';
import { EmptyPlan } from './EmptyPlan';
import { useAuth } from '../auth';
import { destinationPhoto } from '../data/destinations';

export function PlanLayout({ children, section }: { children: ReactNode; section: string }) {
  const { plan, save, hasChanges, saving, workKept } = usePlanner();
  const { user } = useAuth();
  const [error, setError] = useState('');
  if (!plan) return <EmptyPlan />;
  async function keep(copy = false) {
    try {
      await save(copy);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The trip could not be saved. Try again.');
    }
  }
  return (
    <section className="planner-page">
      <Link className="back-link" to={user ? '/my-trips' : '/'}>
        {user ? '← My trips' : '← Home'}
      </Link>
      <div className="trip-cover">
        <img
          src={destinationPhoto(plan.details.destination.destination_id)}
          alt={`${plan.details.destination.city_name} destination`}
          width="960"
          height="653"
        />
        <span>{plan.details.destination.city_name}</span>
      </div>
      <div className="planner-heading">
        <div>
          <div className="trip-meta-line">
            <span>{plan.details.destination.city_name}</span>
            <span>One traveler</span>
            {isSample(plan) ? <span className="sample-tag">Example itinerary</span> : null}
          </div>
          <h1>{plan.title}</h1>
          <p>
            {dateLabel(plan.details.start_date)} — {dateLabel(plan.details.end_date)}
          </p>
        </div>
        <div className="save-control">
          {user ? (
            <button className="button" disabled={!hasChanges || saving} onClick={() => void keep()}>
              {saving
                ? 'Saving…'
                : !hasChanges
                  ? 'Saved to account'
                  : unplannedDays(plan)
                    ? 'Save draft'
                    : 'Save trip'}
            </button>
          ) : (
            <Link className="button" to="/login?next=itinerary">
              Sign in to save trip
            </Link>
          )}
          <p role="status">
            {!user
              ? 'Explore freely. Sign in to keep your trip.'
              : hasChanges
                ? 'Unsaved changes'
                : 'Your saved copy is up to date'}
          </p>
        </div>
      </div>
      {!user ? (
        <p className="storage-warning">
          Visitor work lasts until you refresh or leave. Sign in to save it to your account.
        </p>
      ) : null}
      {error ? (
        <div className="form-error" role="alert">
          <p>{error}</p>
          <button className="text-button" disabled={saving} onClick={() => void keep(true)}>
            Save as a new copy
          </button>
          <Link className="text-link" to="/my-trips">
            View saved trips
          </Link>
        </div>
      ) : null}
      {!workKept ? (
        <p className="storage-warning" role="status">
          Save your itinerary before refreshing or closing this tab.
        </p>
      ) : null}
      <nav className="plan-tabs" aria-label="Itinerary sections">
        <NavLink end to="/itinerary">
          Overview
        </NavLink>
        <NavLink to="/itinerary/day/1" className={section === 'day' ? 'active' : undefined}>
          Daily plan
        </NavLink>
        <NavLink to="/budget">Budget estimate</NavLink>
        {user ? <NavLink to="/my-trips">My trips</NavLink> : null}
      </nav>
      {children}
    </section>
  );
}
