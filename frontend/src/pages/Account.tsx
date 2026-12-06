import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
export function Account() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  if (!user) return <Navigate to="/login" replace />;
  return (
    <section className="planner-page account-page">
      <div className="trip-heading">
        <h1>Account</h1>
        <p>Your account details.</p>
      </div>
      <section className="account-details">
        <dl>
          <div>
            <dt>Name</dt>
            <dd>{user.full_name}</dd>
          </div>
          <div>
            <dt>Email address</dt>
            <dd>{user.email}</dd>
          </div>
        </dl>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button
          className="button secondary"
          onClick={() =>
            void signOut()
              .then(() => navigate('/login', { replace: true }))
              .catch((e: unknown) =>
                setError(e instanceof Error ? e.message : 'Sign-out could not be completed.'),
              )
          }
        >
          Sign out
        </button>
        <Link className="text-link" to="/workspace">
          Return to workspace
        </Link>
      </section>
    </section>
  );
}
