import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { createRomePlan } from '../demo/rome';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { tripSearchFromState } from '../trip-search';
export function StartTrip() {
  const { input, reset, planId, bindPlan } = useTripDraft();
  const { plan, setPlan, hasChanges } = usePlanner();
  const [params] = useSearchParams();
  const goal = params.get('goal');
  const location = useLocation();
  const navigate = useNavigate();
  const done = useRef(false);
  const [confirm, setConfirm] = useState(false);
  const hasInput = !!(
    input.destination_id ||
    input.start_date ||
    input.end_date ||
    input.budget_amount ||
    input.interest_ids.length
  );
  function proceed() {
    if (goal === 'example') {
      setPlan(createRomePlan());
      bindPlan(null);
      navigate('/itinerary', { replace: true });
    } else if (goal === 'new') {
      reset();
      navigate('/trips/new', { replace: true });
    } else {
      const tripSearch = tripSearchFromState(location.state);
      navigate(
        goal === 'trips' || goal === 'workspace'
          ? '/my-trips'
          : goal === 'account'
            ? '/account'
            : '/trips/new',
        { replace: true, state: tripSearch ? { tripSearch } : null },
      );
    }
  }
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    if ((goal === 'example' && plan && hasChanges) || (goal === 'new' && hasInput && !planId))
      setConfirm(true);
    else proceed();
  }, [goal]);
  return (
    <div className="page-message">
      <p role="status">Opening your trip…</p>
      <ConfirmDialog
        open={confirm}
        title={goal === 'example' ? 'Replace the open itinerary?' : 'Start new trip details?'}
        confirmLabel={goal === 'example' ? 'Open Rome example' : 'Start a new trip'}
        cancelLabel="Keep editing"
        onCancel={() => navigate(plan ? '/itinerary' : '/trips/new', { replace: true })}
        onConfirm={() => {
          setConfirm(false);
          proceed();
        }}
      >
        <p>
          Your unsaved working details will be replaced. Trips already saved to your account will
          stay in My trips.
        </p>
      </ConfirmDialog>
    </div>
  );
}
