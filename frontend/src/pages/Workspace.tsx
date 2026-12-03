import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ApiError, request, type User } from '../api';
import { useAuth } from '../auth';
import { useTripDraft } from '../trip-draft';

export function Workspace() {
  const { user, signOut, refresh } = useAuth();
  const { input, reviewed } = useTripDraft();
  const hasDraft = !!(
    input.destination_id ||
    input.start_date ||
    input.end_date ||
    input.budget_amount ||
    input.interest_ids.length ||
    input.currency_code !== 'EUR'
  );
  const navigate = useNavigate();
  const [data, setData] = useState<{ user: User; saved_trip_count: number } | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setError('');
    request<{ user: User; saved_trip_count: number }>('/workspace', { signal: controller.signal })
      .then(setData)
      .catch(async (e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) await refresh();
        else setError(e instanceof Error ? e.message : 'Please try again.');
      });
    return () => controller.abort();
  }, [user?.user_id, attempt, refresh]);
  if (!user) return <Navigate to="/login" replace />;

  async function handleSignOut() {
    setBusy(true);
    setError('');
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign out. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="workspace">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Good to have you here, {user.full_name.split(/\s+/)[0]}.</h1>
          <p>A place to keep your travel plans together.</p>
        </div>
        <button className="button secondary" disabled={busy} onClick={() => void handleSignOut()}>
          {busy ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {error ? (
        <div role="alert" className="form-error">
          {error}{' '}
          <button className="text-button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : null}
      <div className="workspace-grid">
        <section className="trips-panel" aria-labelledby="trips-title">
          <div className="panel-heading">
            <h2 id="trips-title">Your trips</h2>
            <span>{data ? `${data.saved_trip_count} saved` : 'Loading…'}</span>
          </div>
          {data ? (
            <div className="empty-trips">
              <svg width="66" height="66" viewBox="0 0 66 66" fill="none" aria-hidden="true">
                <path
                  d="M17 18h32v37H17zM24 18v-5a9 9 0 0 1 18 0v5M25 27v20M41 27v20"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path d="M23 55v5m20-5v5" stroke="currentColor" strokeWidth="2" />
              </svg>
              <h3>
                {data.saved_trip_count === 0
                  ? 'A little room for your next trip.'
                  : 'Your plans are in good company.'}
              </h3>
              <p>
                {data.saved_trip_count === 0
                  ? 'Your saved itineraries will appear here.'
                  : `${data.saved_trip_count} saved ${data.saved_trip_count === 1 ? 'itinerary is' : 'itineraries are'} linked to your account.`}
              </p>
              <Link
                className="button workspace-plan"
                to={reviewed ? '/trips/review' : '/trips/new'}
              >
                {hasDraft ? 'Continue your draft' : 'Plan a trip'}
              </Link>
            </div>
          ) : (
            <p className="panel-loading" role="status">
              Loading your workspace…
            </p>
          )}
        </section>
        <aside className="account-panel">
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h2>The details</h2>
          <dl>
            <dt>Name</dt>
            <dd>{user.full_name}</dd>
            <dt>Email address</dt>
            <dd>{user.email}</dd>
          </dl>
          <p className="privacy-note">
            Your account keeps your plans personal. Only you can access trips saved here.
          </p>
        </aside>
      </div>
    </section>
  );
}
