import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { Arrow } from '../components/Arrow';

export function GuestAccess() {
  const { user } = useAuth();
  return (
    <section className="auth-layout guest-access">
      <div className="auth-aside">
        <p className="eyebrow">COME IN. LOOK AROUND.</p>
        <h1>
          A trip can start <br />
          without an account.
        </h1>
        <p>Explore a sample itinerary, make it your own, and keep a copy in this browser.</p>
        <div className="aside-rule" />
        <span className="aside-note">There’s no need to introduce yourself.</span>
      </div>
      <div className="auth-card">
        <p className="eyebrow">GUEST ACCESS</p>
        <h2>Make yourself at home.</h2>
        <p className="form-intro">
          Account sign-in isn’t available yet. You can use the current planner as a guest without an
          email or password.
        </p>
        <Link className="button full-width" to="/start?goal=workspace">
          Continue as guest <Arrow />
        </Link>
        <p className="guest-storage-note">
          Saved trips stay in this browser, on this device. Clearing browser data removes them.
        </p>
        {user ? (
          <Link className="text-link" to="/workspace">
            Back to your workspace
          </Link>
        ) : (
          <Link className="text-link" to="/">
            Back to the start
          </Link>
        )}
      </div>
    </section>
  );
}
