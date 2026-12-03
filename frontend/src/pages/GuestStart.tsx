import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { detailsInput, romeDetails } from '../demo/rome';
import { useTripDraft } from '../trip-draft';

export function GuestStart() {
  const { user, continueAsGuest } = useAuth();
  const { update, review } = useTripDraft();
  const [params] = useSearchParams();
  const goal = params.get('goal');
  const navigate = useNavigate();
  const finished = useRef(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (finished.current) return;
    if (!user) {
      let active = true;
      void continueAsGuest().catch(() => {
        if (active) setError('We couldn’t open your guest space. Please try again.');
      });
      return () => {
        active = false;
      };
    }
    // The guest identity scopes the draft provider. Fill the example only after
    // that provider has mounted, so entry never loses the reviewed trip.
    finished.current = true;
    if (goal === 'example') {
      const details = romeDetails();
      update(detailsInput(details));
      review(details);
      navigate('/trips/review', { replace: true });
    } else {
      navigate(
        goal === 'workspace' ? '/workspace' : goal === 'trips' ? '/my-trips' : '/trips/new',
        { replace: true },
      );
    }
  }, [user, continueAsGuest, goal, update, review, navigate, attempt]);

  return (
    <div className="page-message">
      {error ? (
        <>
          <h1>Let’s try that again.</h1>
          <p role="alert">{error}</p>
          <button
            className="button"
            onClick={() => {
              setError('');
              setAttempt((value) => value + 1);
            }}
          >
            Try again
          </button>
          <p>
            <Link className="text-link" to="/">
              Back to the start
            </Link>
          </p>
        </>
      ) : (
        <p role="status">Opening your guest workspace…</p>
      )}
    </div>
  );
}
