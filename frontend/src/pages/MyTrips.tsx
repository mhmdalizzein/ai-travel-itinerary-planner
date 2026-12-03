import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { allActivities, estimate, money } from '../planner/model';
import { dateLabel } from '../trips';

export function MyTrips() {
  const { user } = useAuth();
  const { saved, open, remove } = usePlanner();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  if (!user) return <Navigate to="/login" replace />;
  return (
    <section className="planner-page saved-page">
      <Link className="back-link" to="/workspace">
        ← Your workspace
      </Link>
      <div className="trip-heading">
        <p className="eyebrow">SOMETHING TO LOOK FORWARD TO</p>
        <h1>My trips</h1>
        <p>Your sample itineraries, saved in this browser.</p>
      </div>
      {error ? (
        <p role="alert" className="form-error">
          {error}
        </p>
      ) : null}
      {!saved.length ? (
        <div className="saved-empty">
          <h2>A little room for your next trip.</h2>
          <p>
            Save an itinerary and it will appear here. Clearing browser data removes these local
            demo copies.
          </p>
          <Link className="button" to="/workspace">
            Back to your workspace
          </Link>
        </div>
      ) : (
        <div className="saved-trip-list">
          {saved.map((plan) => {
            const total = estimate(allActivities(plan));
            return (
              <article className="saved-trip" key={plan.id}>
                <div>
                  <p className="eyebrow">
                    {plan.details.destination.city_name} · {plan.details.day_count} DAYS
                  </p>
                  <h2>{plan.title}</h2>
                  <p>
                    {dateLabel(plan.details.start_date)} — {dateLabel(plan.details.end_date)}
                  </p>
                  <p className="saved-estimate">
                    {money(total.known, plan.details.currency_code)}
                    {total.unknown ? ' + unknown costs' : ' estimated'}
                  </p>
                </div>
                <div className="saved-actions">
                  <button
                    className="button"
                    onClick={() => {
                      open(plan.id);
                      navigate('/itinerary');
                    }}
                  >
                    Open trip
                  </button>
                  {pending === plan.id ? (
                    <div
                      className="delete-confirm"
                      role="group"
                      aria-label="Confirm removing this saved trip"
                    >
                      <p>Remove this local copy?</p>
                      <button
                        className="text-button"
                        onClick={() => {
                          try {
                            remove(plan.id);
                            setPending(null);
                          } catch (error) {
                            setError((error as Error).message);
                          }
                        }}
                      >
                        Yes, remove trip
                      </button>
                      <button className="text-button" onClick={() => setPending(null)}>
                        Keep trip
                      </button>
                    </div>
                  ) : (
                    <button className="text-button" onClick={() => setPending(plan.id)}>
                      Remove saved copy
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="local-storage-note">
        Demo storage is local to this browser and profile. It is not a private server account or a
        database save.
      </p>
    </section>
  );
}
