import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { useTripDraft } from '../trip-draft';
import { useSavedTripOpener } from '../planner/useSavedTripOpener';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { allActivities, cents, estimate, money, unplannedDays } from '../planner/model';
import { dateLabel } from '../trips';
import catalog from '../demo/catalog.json';
export function GuestWorkspace() {
  const { user, signOut } = useAuth();
  const { plan, setPlan, saved, hasChanges, save, saving, storageError } = usePlanner();
  const { input, reviewed, reset, planId, workKept } = useTripDraft();
  const { requestOpen, confirmation, error: openError } = useSavedTripOpener();
  const navigate = useNavigate();
  const [error, setError] = useState(''),
    [pending, setPending] = useState<'leave' | 'close' | 'details' | null>(null),
    [busy, setBusy] = useState(false);
  const focus = useRef<HTMLParagraphElement>(null);
  if (!user) return <Navigate to="/login" replace />;
  const hasDetails = !!(
      input.destination_id ||
      input.start_date ||
      input.end_date ||
      input.budget_amount ||
      input.interest_ids.length
    ),
    separateDetails = hasDetails && (!plan || planId !== plan.id);
  const city = catalog.destinations.find(
    (city) => String(city.destination_id) === input.destination_id,
  );
  async function leave() {
    setBusy(true);
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Guest mode could not close.');
      setBusy(false);
      setPending(null);
    }
  }
  async function keep() {
    try {
      await save();
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The trip could not be saved.');
      requestAnimationFrame(() => focus.current?.focus());
    }
  }
  return (
    <section className="workspace workspace-home">
      <div className="page-heading-row">
        <div>
          <h1>Workspace</h1>
          <p>Your open itinerary and recent saved trips.</p>
        </div>
        <Link className="button" to="/start?goal=new">
          Plan a trip
        </Link>
      </div>
      {error || openError ? (
        <p ref={focus} tabIndex={-1} className="form-error" role="alert">
          {error || openError}
        </p>
      ) : null}
      {storageError ? (
        <p className="storage-warning" role="status">
          {storageError} <Link to="/account">Manage storage</Link>
        </p>
      ) : null}
      <div className="workspace-main">
        <section className="workspace-working">
          <div className="section-label-row">
            <h2>Working itinerary</h2>
            {plan ? (
              <button
                className="text-button"
                onClick={() => (hasChanges ? setPending('close') : setPlan(null))}
              >
                Close itinerary
              </button>
            ) : null}
          </div>
          {plan ? (
            <>
              <div className="working-trip-heading">
                <p>{plan.details.destination.city_name}</p>
                <h3>{plan.title}</h3>
                <span>
                  {dateLabel(plan.details.start_date)} — {dateLabel(plan.details.end_date)}
                </span>
              </div>
              {reviewed && planId === plan.id ? (
                <Link className="text-link" to="/trips/review">
                  Review trip details
                </Link>
              ) : null}
              <ol className="working-days">
                {plan.days.slice(0, 5).map((day, index) => (
                  <li key={day.day_date}>
                    <Link to={`/itinerary/day/${index + 1}`}>
                      <span>Day {index + 1}</span>
                      <strong>{day.day_title}</strong>
                      <small>
                        {day.activities.length ? `${day.activities.length} stops` : 'Not planned'}
                      </small>
                    </Link>
                  </li>
                ))}
              </ol>
              {plan.days.length > 5 ? (
                <p className="quiet-note">{plan.days.length - 5} more days in the itinerary</p>
              ) : null}
              <div className="action-row">
                <Link className="button" to="/itinerary">
                  Continue itinerary
                </Link>
                {hasChanges ? (
                  <button
                    className="button secondary"
                    disabled={saving}
                    onClick={() => void keep()}
                  >
                    {saving ? 'Saving…' : unplannedDays(plan) ? 'Save draft' : 'Save trip'}
                  </button>
                ) : (
                  <span className="saved-status">Saved in this browser</span>
                )}
              </div>
            </>
          ) : (
            <div className="workspace-empty">
              <h3>No itinerary open</h3>
              <p>
                Start with a destination and dates, or open the Rome example to explore the planner.
              </p>
              <Link className="text-link" to="/start?goal=example">
                Explore the Rome example →
              </Link>
            </div>
          )}
          {separateDetails ? (
            <div className="workspace-outline">
              <div>
                <h3>Trip details in progress</h3>
                <p>
                  {city?.city_name ?? 'Destination to choose'}
                  {reviewed
                    ? ` · ${reviewed.day_count} days · ${money(cents(reviewed.budget_amount), reviewed.currency_code)}`
                    : ''}
                </p>
                <small>{workKept ? 'Kept in this tab' : 'Not stored by this browser'}</small>
              </div>
              <div>
                <Link className="text-link" to={reviewed ? '/trips/review' : '/trips/new'}>
                  Continue details
                </Link>
                <button className="text-button" onClick={() => setPending('details')}>
                  Clear details
                </button>
              </div>
            </div>
          ) : null}
        </section>
        <aside className="workspace-saved">
          <div className="section-label-row">
            <h2>Recently saved</h2>
            <Link className="text-link" to="/my-trips">
              View all ({saved.length})
            </Link>
          </div>
          {saved.length ? (
            <ul className="recent-trip-list">
              {[...saved]
                .sort((a, b) => (b.saved_at ?? '').localeCompare(a.saved_at ?? ''))
                .slice(0, 3)
                .map((trip) => (
                  <li key={trip.id}>
                    <button onClick={() => requestOpen(trip.id)}>
                      <strong>{trip.title}</strong>
                      <span>
                        {dateLabel(trip.details.start_date)} · {trip.days.length} days
                      </span>
                      <small>
                        {money(estimate(allActivities(trip)).known, trip.details.currency_code)}{' '}
                        known costs
                      </small>
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="workspace-saved-empty">
              No saved trips yet. Save a trip to keep it after this tab closes.
            </p>
          )}
          <div className="workspace-storage-link">
            <h3>Saved on this device</h3>
            <p>
              No account is needed. Use the same browser to reopen your trips, or download a backup.
            </p>
            <Link className="text-link" to="/account">
              Browser storage and backups
            </Link>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => (hasChanges || separateDetails ? setPending('leave') : void leave())}
            >
              Leave guest mode
            </button>
          </div>
        </aside>
      </div>
      {confirmation}
      <ConfirmDialog
        open={pending !== null}
        title={
          pending === 'leave'
            ? 'Leave guest mode?'
            : pending === 'close'
              ? 'Close this working itinerary?'
              : 'Clear these trip details?'
        }
        confirmLabel={
          pending === 'leave'
            ? 'Leave guest mode'
            : pending === 'close'
              ? 'Close itinerary'
              : 'Clear details'
        }
        cancelLabel="Keep editing"
        destructive
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending === 'leave') void leave();
          else {
            if (pending === 'close') setPlan(null);
            else reset();
            setPending(null);
          }
        }}
      >
        <p>
          {pending === 'leave'
            ? 'The working itinerary and trip details in this tab will be cleared. Saved browser copies will stay available.'
            : pending === 'close'
              ? 'This discards the open working version. Any saved copy remains in My trips.'
              : 'This clears the outline you are working on. Open and saved itineraries stay as they are.'}
        </p>
      </ConfirmDialog>
    </section>
  );
}
