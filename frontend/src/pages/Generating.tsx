import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { canUseRome, createRomePlan } from '../demo/rome';

const steps = [
  'Gathering the sample stops',
  'Putting the days in order',
  'Bringing the outline together',
];
export function Generating() {
  const { reviewed } = useTripDraft();
  const { setPlan } = usePlanner();
  const [query] = useSearchParams();
  const [failed, setFailed] = useState(query.get('example') === 'error');
  const [phase, setPhase] = useState(0);
  const navigate = useNavigate();
  useEffect(() => {
    if (!reviewed || failed) return;
    const timers = [
      setTimeout(() => setPhase(1), 350),
      setTimeout(() => setPhase(2), 700),
      setTimeout(() => {
        setPlan(createRomePlan(canUseRome(reviewed) ? reviewed : undefined));
        navigate('/itinerary', { replace: true });
      }, 1150),
    ];
    return () => timers.forEach(clearTimeout);
  }, [reviewed, failed, setPlan, navigate]);
  if (!reviewed) return <Navigate to="/trips/new" replace />;
  return (
    <section className="generation-page">
      <p className="eyebrow">A LITTLE STRUCTURE FOR YOUR DAYS</p>
      <h1>{failed ? 'Let’s give that another try.' : 'Putting the example in order.'}</h1>
      {failed ? (
        <>
          <p role="alert">We couldn’t prepare the itinerary. Your trip details are still here.</p>
          <div className="action-row">
            <button
              className="button"
              onClick={() => {
                setPhase(0);
                setFailed(false);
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
        <>
          <p>Loading the Rome storyboard example. No live AI request is made.</p>
          <ol className="generation-steps" aria-live="polite">
            {steps.map((step, index) => (
              <li key={step} className={index <= phase ? 'current' : ''}>
                <span aria-hidden="true">{index < phase ? '✓' : `0${index + 1}`}</span>
                {step}
              </li>
            ))}
          </ol>
          <Link className="text-link" to="/trips/review">
            Back to your details
          </Link>
        </>
      )}
    </section>
  );
}
