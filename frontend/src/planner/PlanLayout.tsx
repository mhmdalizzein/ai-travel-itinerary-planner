import { Link, NavLink, Navigate } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { usePlanner } from './context';
import { dateLabel } from '../trips';

export function PlanLayout({ children, section }: { children: ReactNode; section: string }) {
  const { plan, save, hasChanges } = usePlanner();
  const [error, setError] = useState('');
  if (!plan) return <Navigate to="/workspace" replace />;
  return (
    <section className="planner-page">
      <Link className="back-link" to="/workspace">
        ← Your workspace
      </Link>
      <div className="planner-heading">
        <div>
          <p className="eyebrow">
            {plan.details.destination.city_name.toUpperCase()} · ONE TRAVELER · SAMPLE ITINERARY
          </p>
          <h1>{plan.title}</h1>
          <p>
            {dateLabel(plan.details.start_date)} — {dateLabel(plan.details.end_date)}
          </p>
        </div>
        <div className="save-control">
          <button
            className="button"
            disabled={!hasChanges}
            onClick={() => {
              try {
                save();
                setError('');
              } catch (error) {
                setError(
                  error instanceof Error ? error.message : 'Could not save. Please try again.',
                );
              }
            }}
          >
            {hasChanges ? 'Save trip' : 'Saved in this browser'}
          </button>
          <p role="status">
            {hasChanges ? 'Changes are not saved yet.' : 'Your local copy is up to date.'}
          </p>
        </div>
      </div>
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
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
