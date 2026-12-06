import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { canUseRome, createRomePlan } from '../demo/rome';
import { createEmptyPlan } from '../planner/model';

export function Generating() {
  const { reviewed, bindPlan } = useTripDraft();
  const { setPlan } = usePlanner();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(query.get('example') === 'error');
  const [attempt, setAttempt] = useState(0);
  const manual = query.get('mode') === 'manual';
  useEffect(() => {
    if (!reviewed || failed) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        const next = manual
          ? createEmptyPlan(reviewed)
          : createRomePlan(canUseRome(reviewed) ? reviewed : undefined);
        if (active) {
          setPlan(next);
          if (manual || canUseRome(reviewed)) bindPlan(next.id);
          navigate('/itinerary', { replace: true });
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [reviewed, failed, manual, attempt, setPlan, navigate]);
  if (!reviewed) return <Navigate to="/trips/new" replace />;
  return (
    <section className="page-message">
      <h1>{failed ? 'The itinerary couldn’t open' : 'Opening your itinerary…'}</h1>
      {failed ? (
        <>
          <p role="alert">Your trip details are still here. Try again or return to the review.</p>
          <div className="action-row centered">
            <button
              className="button"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </button>
            <Link className="text-link" to="/trips/review">
              Review your details
            </Link>
          </div>
        </>
      ) : (
        <p role="status">Preparing the days for your trip.</p>
      )}
    </section>
  );
}
