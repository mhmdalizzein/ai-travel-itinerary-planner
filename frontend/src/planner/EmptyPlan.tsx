import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
export function EmptyPlan() {
  const { user } = useAuth();
  return (
    <section className="planner-page empty-plan">
      <h1>No itinerary open</h1>
      <p>Open a saved trip or start with a destination and dates.</p>
      <div className="action-row">
        <Link className="button" to="/plan">
          Plan a trip
        </Link>
        {user ? (
          <Link className="button secondary" to="/my-trips">
            Open saved trips
          </Link>
        ) : (
          <Link className="button secondary" to="/example">
            Explore the example
          </Link>
        )}
      </div>
    </section>
  );
}
