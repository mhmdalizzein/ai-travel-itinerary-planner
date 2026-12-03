import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { useTripDraft } from '../trip-draft';
import { detailsInput, romeDetails } from '../demo/rome';
import { useRef, useState } from 'react';

export function GuestWorkspace() {
  const { user, signOut } = useAuth();
  const { saved, plan } = usePlanner();
  const { input, reviewed, update, review } = useTripDraft();
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmation = useRef<HTMLDivElement>(null);
  const leaveButton = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  if (!user) return <Navigate to="/" replace />;
  const hasDraft = !!(
    input.destination_id ||
    input.start_date ||
    input.budget_amount ||
    input.interest_ids.length
  );
  function example() {
    const details = romeDetails();
    update(detailsInput(details));
    review(details);
    navigate('/trips/review');
  }
  async function leave() {
    setBusy(true);
    try {
      await signOut();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
      setBusy(false);
    }
  }
  return (
    <section className="workspace">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">GUEST WORKSPACE</p>
          <h1>Your travel workspace.</h1>
          <p>A place to keep your travel plans together. No account needed.</p>
        </div>
        <button
          ref={leaveButton}
          className="button secondary"
          disabled={busy}
          onClick={() => {
            if (!hasDraft && !plan) {
              void leave();
              return;
            }
            setLeaving(true);
            requestAnimationFrame(() => confirmation.current?.focus());
          }}
        >
          Leave guest mode
        </button>
      </div>
      {leaving ? (
        <div
          className="guest-leave-confirmation"
          ref={confirmation}
          tabIndex={-1}
          role="group"
          aria-labelledby="leave-title"
        >
          <h2 id="leave-title">Leave your guest workspace?</h2>
          <p>Your saved trips will stay here. Unsaved trip details and changes will be cleared.</p>
          <div className="action-row">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => {
                setLeaving(false);
                requestAnimationFrame(() => leaveButton.current?.focus());
              }}
            >
              Keep planning
            </button>
            <button className="text-button" disabled={busy} onClick={() => void leave()}>
              {busy ? 'Leaving…' : 'Leave and clear unsaved changes'}
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="form-error">
          {error}
        </p>
      ) : null}
      <div className="workspace-grid">
        <section className="trips-panel">
          <div className="panel-heading">
            <h2>Your next few days</h2>
            <span>{saved.length} saved locally</span>
          </div>
          <div className="workspace-intro">
            <p className="eyebrow">A STARTING POINT</p>
            <h3>
              Three days, one city, <br />a little room to wander.
            </h3>
            <p>Explore a sample itinerary for Rome, or start with your own trip details.</p>
            <div className="action-row">
              <button className="button" onClick={example}>
                Explore the Rome example <span aria-hidden="true">→</span>
              </button>
              <Link className="text-link" to={reviewed ? '/trips/review' : '/trips/new'}>
                {hasDraft ? 'Continue your details' : 'Enter trip details'}
              </Link>
            </div>
            {plan ? (
              <Link className="text-link continue-plan" to="/itinerary">
                Return to your open itinerary →
              </Link>
            ) : null}
          </div>
        </section>
        <aside className="account-panel">
          <p className="eyebrow">YOUR GUEST SPACE</p>
          <h2>Here, in this browser.</h2>
          <p className="guest-storage-note">
            Save a trip to come back to it on this device. Your saved copies stay here when you
            leave guest mode.
          </p>
          <p className="privacy-note">
            Use the same browser to reopen your trips. Clearing its data removes saved copies. Save
            your open plan before leaving; unsaved changes won’t be kept.
          </p>
          <Link className="text-link" to="/my-trips">
            View saved trips →
          </Link>
        </aside>
      </div>
    </section>
  );
}
