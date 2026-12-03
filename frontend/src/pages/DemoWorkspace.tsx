import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { useTripDraft } from '../trip-draft';
import { detailsInput, romeDetails } from '../demo/rome';
import { useState } from 'react';

export function DemoWorkspace() {
  const { user, signOut } = useAuth();
  const { saved, plan } = usePlanner();
  const { input, reviewed, update, review } = useTripDraft();
  const [error, setError] = useState('');
  const navigate = useNavigate();
  if (!user) return <Navigate to="/login" replace />;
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
  return (
    <section className="workspace">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1>Good to have you here, {user.full_name.split(/\s+/)[0]}.</h1>
          <p>A place to keep your travel plans together.</p>
        </div>
        <button
          className="button secondary"
          onClick={() => void signOut().catch((error) => setError(error.message))}
        >
          Sign out of demo
        </button>
      </div>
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
            <p>Try the Rome example from the storyboard, or start with your own trip details.</p>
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
          <p className="eyebrow">YOUR DEMO PROFILE</p>
          <h2>The details</h2>
          <dl>
            <dt>Name</dt>
            <dd>{user.full_name}</dd>
            <dt>Email address</dt>
            <dd>{user.email}</dd>
          </dl>
          <p className="privacy-note">
            Sample trips are saved only in this browser. This preview does not create real accounts
            or send passwords to a server.
          </p>
          <Link className="text-link" to="/my-trips">
            View saved trips →
          </Link>
        </aside>
      </div>
    </section>
  );
}
