import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request } from '../api';
import { Arrow } from '../components/Arrow';
import { ItineraryPreview } from '../planner/ItineraryPreview';
import { PrintItinerary } from '../planner/PrintItinerary';
import { TripTools } from '../planner/TripTools';
import { isPlan } from '../planner/storage';
import type { Plan } from '../planner/model';
import { routeName } from '../planner/cities';
import { dateLabel } from '../trips';

/** Someone else's trip, opened from a share link: view, print or add to calendar only. */
export function SharedTrip() {
  const { token = '' } = useParams();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    request<{ plan: unknown }>(`/shared?${new URLSearchParams({ token })}`, {
      signal: abort.signal,
    })
      .then(({ plan }) => {
        if (abort.signal.aborted) return;
        if (isPlan(plan)) setPlan(plan);
        else setError('This shared trip could not be read.');
      })
      .catch(
        (e) => !abort.signal.aborted && setError(e instanceof Error ? e.message : 'Try again.'),
      );
    return () => abort.abort();
  }, [token]);
  if (error)
    return (
      <section className="shared-trip-missing">
        <h1>This trip isn’t available</h1>
        <p>{error}</p>
        <Link className="button" to="/plan">
          Plan your own trip <Arrow />
        </Link>
      </section>
    );
  if (!plan)
    return (
      <p className="map-loading" role="status">
        Opening the shared trip…
      </p>
    );
  return (
    <div className="shared-trip">
      <header className="shared-header">
        <p className="shared-tag">Shared itinerary · view only</p>
        <h1>{plan.title}</h1>
        <p>
          {routeName(plan)} · {dateLabel(plan.details.start_date)} –{' '}
          {dateLabel(plan.details.end_date)} · {plan.days.length}{' '}
          {plan.days.length === 1 ? 'day' : 'days'}
        </p>
      </header>
      <TripTools plan={plan} />
      <ItineraryPreview shared={plan} />
      <PrintItinerary plan={plan} />
      <aside className="shared-cta">
        <p>Want a plan like this for your own trip?</p>
        <Link className="button" to="/plan">
          Start planning <Arrow />
        </Link>
      </aside>
    </div>
  );
}
