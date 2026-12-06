import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
export function EmptyPlan() {
  const { user } = useAuth();
  return (
    <section className="planner-page empty-plan">
      <h1>No itinerary open</h1>
      <p>Open a saved trip or start with a destination and dates.</p>
      <div className="action-row">
        <Link className="button" to={user ? '/start?goal=details' : '/login?next=details'}>
          Plan a trip
        </Link>
        <Link className="button secondary" to={user ? '/start?goal=trips' : '/login?next=trips'}>
          Open saved trips
        </Link>
      </div>
    </section>
  );
}
