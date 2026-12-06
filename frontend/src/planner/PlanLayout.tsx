import { Link, NavLink } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { usePlanner } from './context';
import { isSample, unplannedDays } from './model';
import { dateLabel } from '../trips';
import { EmptyPlan } from './EmptyPlan';

export function PlanLayout({ children, section }: { children: ReactNode; section: string }) {
  const { plan, save, hasChanges, saving, workKept } = usePlanner();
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
      <Link className="back-link" to="/workspace">
        ← Workspace
      </Link>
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
          <button className="button" disabled={!hasChanges || saving} onClick={() => void keep()}>
            {saving
              ? 'Saving…'
              : !hasChanges
                ? 'Saved in this browser'
                : unplannedDays(plan)
                  ? 'Save draft'
                  : 'Save trip'}
          </button>
          <p role="status">
            {hasChanges
              ? workKept
                ? 'Working copy kept in this tab'
                : 'Unsaved changes'
              : 'Your saved copy is up to date'}
          </p>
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
      {!workKept ? (
        <p className="storage-warning" role="status">
          This browser could not keep a working copy. Save or download your itinerary before closing
          this tab.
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
        <NavLink to="/my-trips">My trips</NavLink>
      </nav>
      {children}
    </section>
  );
}
