import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { createRomePlan } from '../demo/rome';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { ConfirmDialog } from '../components/ConfirmDialog';
export function GuestStart() {
  const { user, continueAsGuest } = useAuth();
  const { input, reset, planId, bindPlan } = useTripDraft();
  const { plan, setPlan, hasChanges } = usePlanner();
  const [params] = useSearchParams(),
    navigate = useNavigate();
  const goal = params.get('goal');
  const finished = useRef(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0),
    [confirm, setConfirm] = useState(false);
  const hasInput = !!(
    input.destination_id ||
    input.start_date ||
    input.end_date ||
    input.budget_amount ||
    input.interest_ids.length
  );
  function perform() {
    if (goal === 'example') {
      setPlan(createRomePlan());
      bindPlan(null);
      navigate('/itinerary', { replace: true });
    } else if (goal === 'new') {
      reset();
      navigate('/trips/new', { replace: true });
    } else
      navigate(
        goal === 'workspace'
          ? '/workspace'
          : goal === 'trips'
            ? '/my-trips'
            : goal === 'account'
              ? '/account'
              : '/trips/new',
        { replace: true },
      );
  }
  useEffect(() => {
    if (finished.current) return;
    if (!user) {
      let active = true;
      void continueAsGuest().catch(() => {
        if (active) setError('Your guest space could not open. Please try again.');
      });
      return () => {
        active = false;
      };
    }
    finished.current = true;
    if ((goal === 'example' && plan && hasChanges) || (goal === 'new' && hasInput && !planId))
      setConfirm(true);
    else perform();
  }, [user, goal, continueAsGuest, attempt]);
  return (
    <div className="page-message">
      {error ? (
        <>
          <h1>Guest access couldn’t open</h1>
          <p role="alert">{error}</p>
          <button
            className="button"
            onClick={() => {
              finished.current = false;
              setError('');
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
          <p>
            <Link className="text-link" to="/">
              Back to home
            </Link>
          </p>
        </>
      ) : (
        <p role="status">Opening your trip…</p>
      )}
      <ConfirmDialog
        open={confirm}
        title={goal === 'example' ? 'Replace the open itinerary?' : 'Start new trip details?'}
        confirmLabel={goal === 'example' ? 'Open Rome example' : 'Start a new trip'}
        cancelLabel="Keep editing"
        onCancel={() => {
          setConfirm(false);
          navigate(goal === 'example' && plan ? '/itinerary' : '/trips/new', { replace: true });
        }}
        onConfirm={() => {
          setConfirm(false);
          perform();
        }}
      >
        <p>
          {goal === 'example'
            ? 'The open itinerary has unsaved changes. The example will replace that working version. Saved trips and separate trip details will stay available.'
            : 'The current trip details have not been used in an itinerary. Starting again clears those details. Saved and open itineraries will stay available.'}
        </p>
      </ConfirmDialog>
    </div>
  );
}
