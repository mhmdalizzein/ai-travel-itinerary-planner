import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { useTripDraft } from '../trip-draft';
import { ConfirmDialog } from '../components/ConfirmDialog';
export function Account() {
  const { user, signOut } = useAuth();
  const { hasChanges } = usePlanner();
  const { input, planId } = useTripDraft();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (!user) return null;
  const draft =
    !planId &&
    !!(
      input.destination_id ||
      input.start_date ||
      input.end_date ||
      input.budget_amount ||
      input.interest_ids.length
    );
  async function leave() {
    setBusy(true);
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-out failed. Try again.');
      setBusy(false);
      setConfirm(false);
    }
  }
  return (
    <section className="planner-page account-page">
      <div className="page-heading-row">
        <div>
          <h1>Account</h1>
          <p>Your profile and sign-in details.</p>
        </div>
      </div>
      <div className="account-profile">
        <h2>Personal details</h2>
        <dl>
          <div>
            <dt>Name</dt>
            <dd>{user.full_name}</dd>
          </div>
          <div>
            <dt>Email address</dt>
            <dd>
              {user.email}
              {user.email_verified === false
                ? ' · not confirmed yet'
                : user.email_verified
                  ? ' · confirmed'
                  : ''}
            </dd>
          </div>
        </dl>
        <p>Your saved trips are private to this account.</p>
        {error ? (
          <p role="alert" className="form-error">
            {error}
          </p>
        ) : null}
        <div className="action-row">
          <Link className="button" to="/my-trips">
            View My trips
          </Link>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => (hasChanges || draft ? setConfirm(true) : void leave())}
          >
            {busy ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Sign out with unsaved changes?"
        confirmLabel="Sign out"
        cancelLabel="Keep working"
        busy={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void leave()}
      >
        <p>
          Your unsaved working details will be cleared. Trips already saved to your account will
          remain available after you sign in again.
        </p>
      </ConfirmDialog>
    </section>
  );
}
