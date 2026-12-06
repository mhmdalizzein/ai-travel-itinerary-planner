import { Link } from 'react-router-dom';
export function EmptyPlan() {
  return (
    <section className="planner-page empty-plan">
      <h1>No itinerary open</h1>
      <p>Open a saved trip or start with a destination and dates.</p>
      <div className="action-row">
        <Link className="button" to="/start?goal=details">
          Plan a trip
        </Link>
        <Link className="button secondary" to="/start?goal=trips">
          Open saved trips
        </Link>
      </div>
    </section>
  );
}
