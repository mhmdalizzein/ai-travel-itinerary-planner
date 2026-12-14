import { Link, NavLink } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { usePlanner } from './context';
import { isSample, unplannedDays, allActivities, estimate, money } from './model';
import { dateLabel } from '../trips';
import { EmptyPlan } from './EmptyPlan';
import { useAuth } from '../auth';
import { destinationMedia, destinationPhoto } from '../data/destinations';

export function PlanLayout({ children, section }: { children: ReactNode; section: string }) {
  const { plan, save, hasChanges, saving, workKept } = usePlanner();
  const { user } = useAuth();
  const [error, setError] = useState('');
  if (!plan) return <EmptyPlan />;
  const total = estimate(allActivities(plan));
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
          {destinationMedia[plan.details.destination.destination_id] ? (
            <img
              src={destinationPhoto(plan.details.destination.destination_id)}
              alt={`${plan.details.destination.city_name} destination`}
              width="960"
              height="653"
            />
          ) : (
            <div className="destination-type-cover">
              <span>
                {plan.details.destination.country_name ??
                  plan.details.destination.country_name ??
                  plan.details.destination.country_code}
              </span>
              <strong>{plan.details.destination.city_name}</strong>
              <small>{plan.details.destination.region}</small>
            </div>
          )}
        </div>
        <div className="planner-heading">
          <div>
            <div className="trip-meta-line">
              <strong className="destination-label">
                {plan.details.destination.city_name},{' '}
                {destinationMedia[plan.details.destination.destination_id]?.country ??
                  plan.details.destination.country_name ??
                  plan.details.destination.country_code}
              </strong>
              {isSample(plan) ? <span className="sample-tag">Example itinerary</span> : null}
            </div>
            <h1>{plan.title}</h1>
            <p>
              {dateLabel(plan.details.start_date)} — {dateLabel(plan.details.end_date)} ·{' '}
              <Link to="/budget">
                <span data-testid="itinerary-total">
                  {total.unknown && !total.known
                    ? 'Prices to confirm'
                    : money(total.known, plan.details.currency_code)}
                </span>{' '}
                {total.unknown && !total.known ? '' : total.unknown ? 'known costs' : 'estimated'}
              </Link>
            </p>
          </div>
          <div className="save-control">
            {user ? (
              <button
                className="button"
                disabled={!hasChanges || saving}
                onClick={() => void keep()}
              >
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
                ? 'Unsaved trip. Sign in before refreshing or leaving.'
                : hasChanges
                  ? 'Unsaved changes'
                  : 'Your saved copy is up to date'}
            </p>
          </div>
        </div>
      </div>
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
      {user && !workKept ? (
        <p className="storage-warning" role="status">
          Save your itinerary before refreshing or closing this tab.
        </p>
      ) : null}
      <nav className="plan-tabs" aria-label="Itinerary sections">
        <NavLink end to="/itinerary">
          Itinerary
        </NavLink>
        <NavLink to="/budget">Costs</NavLink>
        <NavLink to="/flights">Flights</NavLink>
      </nav>
      {children}
    </section>
  );
}
