import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
export function GuestAccess() {
  const { user } = useAuth();
  return (
    <section className="guest-entry-page">
      <div>
        <h1>Continue without an account</h1>
        <p>
          Plan a trip, edit the days and save a copy in this browser. No email or password is
          needed.
        </p>
        <Link className="button" to="/start?goal=workspace">
          Continue as guest <span aria-hidden="true">→</span>
        </Link>
        {user ? (
          <Link className="text-link" to="/itinerary">
            Return to your work
          </Link>
        ) : (
          <Link className="text-link" to="/">
            Back to home
          </Link>
        )}
      </div>
      <aside>
        <h2>What happens to your trips?</h2>
        <ul>
          <li>Your working details are kept in this tab, including when you refresh.</li>
          <li>Saved copies stay on this device after you leave guest mode.</li>
          <li>You can download a backup to move saved trips to another browser.</li>
        </ul>
        <p>
          Online accounts and cloud saves need the later backend connection. Guest access includes
          the current planning features.
        </p>
        <Link className="text-link" to="/help">
          More about guest access
        </Link>
      </aside>
    </section>
  );
}
