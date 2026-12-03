import { Link } from 'react-router-dom';

export function TripSteps({ step }: { step: 'details' | 'review' }) {
  return (
    <div className="trip-progress">
      <span className="trip-progress-mobile">Step {step === 'details' ? '1' : '2'} of 2</span>
      <ol className="trip-steps" aria-label="Trip creation progress">
        <li aria-current={step === 'details' ? 'step' : undefined}>
          {step === 'review' ? (
            <Link to="/trips/new">
              <span aria-hidden="true">✓</span>Trip details
            </Link>
          ) : (
            <>
              <span aria-hidden="true">1</span>Trip details
            </>
          )}
        </li>
        <li aria-current={step === 'review' ? 'step' : undefined}>
          <span aria-hidden="true">2</span>Review
        </li>
      </ol>
    </div>
  );
}
