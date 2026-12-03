import { useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { cityLabel, dateLabel } from '../trips';
import { budgetGuide } from '../trip-budget';
import { TripSteps } from '../components/TripSteps';
import { isDemo } from '../config';
import { canUseRome, romeDetails } from '../demo/rome';

export function TripReview() {
  const { user } = useAuth();
  const { reviewed } = useTripDraft();
  const { plan, hasChanges } = usePlanner();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const previewLink = useRef<HTMLAnchorElement>(null);
  const keepPlan = useRef<HTMLButtonElement>(null);
  if (!user) return <Navigate to="/login" replace />;
  if (!reviewed) return <Navigate to="/trips/new" replace />;
  const budget = budgetGuide(
    reviewed.budget_amount,
    { code: reviewed.currency_code },
    reviewed.day_count,
  )!;
  const usableExample = canUseRome(reviewed);
  const sample = romeDetails();
  function cancelOpen() {
    setConfirmOpen(false);
    requestAnimationFrame(() => previewLink.current?.focus());
  }
  return (
    <section className="trip-page review-page trip-review-page">
      <div className="trip-page-top">
        <Link to="/trips/new" className="back-link">
          ← Back to your details
        </Link>
        <TripSteps step="review" />
      </div>
      <div className="trip-heading">
        <p className="eyebrow">THE OUTLINE OF YOUR TRIP</p>
        <h1>A little closer to {reviewed.destination.city_name}.</h1>
        <p>
          Here’s the plan so far. Check the details, or change anything that needs another look.
        </p>
      </div>
      <div className="review-layout">
        <section className="review-card" aria-labelledby="review-title">
          <div className="panel-heading">
            <h2 id="review-title">Your trip details</h2>
            <span className="draft-label">Unsaved draft</span>
          </div>
          <dl className="review-details">
            <div>
              <dt>
                Destination
                <Link
                  className="review-edit-link"
                  to="/trips/new?edit=destination"
                  aria-label="Edit destination"
                >
                  Edit
                </Link>
              </dt>
              <dd>{cityLabel(reviewed.destination)}</dd>
            </div>
            <div>
              <dt>
                Travel dates
                <Link
                  className="review-edit-link"
                  to="/trips/new?edit=dates"
                  aria-label="Edit travel dates"
                >
                  Edit
                </Link>
              </dt>
              <dd>
                {dateLabel(reviewed.start_date)} — {dateLabel(reviewed.end_date)}
                <span className="detail-subline">
                  {reviewed.day_count} {reviewed.day_count === 1 ? 'day' : 'days'} · One traveler
                </span>
              </dd>
            </div>
            <div>
              <dt>
                Total budget
                <Link
                  className="review-edit-link"
                  to="/trips/new?edit=budget"
                  aria-label="Edit budget"
                >
                  Edit
                </Link>
              </dt>
              <dd>
                <strong className="review-budget" data-testid="review-budget">
                  {budget.total}
                </strong>
                <span className="detail-subline">About {budget.daily} per day</span>
                <span className="detail-subline">For activities, food, and local travel</span>
              </dd>
            </div>
            <div>
              <dt>
                Your interests
                <Link
                  className="review-edit-link"
                  to="/trips/new?edit=interests"
                  aria-label="Edit interests"
                >
                  Edit
                </Link>
              </dt>
              <dd>
                <ul className="review-interests">
                  {reviewed.interests.map((interest) => (
                    <li key={interest.interest_id}>{interest.name}</li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
          <p className="review-guide">
            The daily amount is a rounded spending guide. It doesn’t estimate what your itinerary
            will cost. Flights and accommodation are separate.
          </p>
          <Link className="button secondary" to="/trips/new">
            Edit details
          </Link>
        </section>
        <aside className="review-next">
          <p className="eyebrow">WHAT COMES NEXT</p>
          <h2>
            {isDemo
              ? usableExample
                ? 'Take a look at your days.'
                : 'Your outline is ready.'
              : 'The details are in place.'}
          </h2>
          <p>
            {isDemo
              ? usableExample
                ? 'Open the three-day Rome sample with your dates and budget. You can explore each day, change the stops, and follow the costs.'
                : `Itinerary generation for ${reviewed.destination.city_name} isn’t available yet. You can keep refining these details, or explore the Rome sample to try the daily plan, editing, and budget tools.`
              : 'This is your trip outline. An itinerary hasn’t been created or saved yet.'}
          </p>
          {isDemo && !usableExample ? (
            <div className="review-sample-scope">
              <span className="eyebrow">THE AVAILABLE SAMPLE</span>
              <strong>
                {sample.destination.city_name} · {sample.day_count} days ·{' '}
                {
                  budgetGuide(
                    sample.budget_amount,
                    { code: sample.currency_code },
                    sample.day_count,
                  )!.total
                }
              </strong>
              <p>
                {dateLabel(sample.start_date)} — {dateLabel(sample.end_date)}. This opens a separate
                sample itinerary; your current trip details stay available here.
              </p>
            </div>
          ) : null}
          {isDemo ? (
            <>
              <Link
                ref={previewLink}
                className="button preview-itinerary"
                to="/generating"
                onClick={(event) => {
                  if (plan && hasChanges) {
                    event.preventDefault();
                    setConfirmOpen(true);
                    requestAnimationFrame(() => keepPlan.current?.focus());
                  }
                }}
              >
                {usableExample ? 'Preview this itinerary' : 'Explore the Rome example'}{' '}
                <span aria-hidden="true">→</span>
              </Link>
              {confirmOpen ? (
                <div
                  className="example-confirmation"
                  role="group"
                  aria-labelledby="open-example-title"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      cancelOpen();
                    }
                  }}
                >
                  <p id="open-example-title">Replace your open itinerary?</p>
                  <p>
                    Its unsaved changes will be cleared when the sample opens. Saved copies will
                    stay in My trips.
                  </p>
                  <button
                    ref={keepPlan}
                    className="button secondary"
                    type="button"
                    onClick={cancelOpen}
                  >
                    Keep my open plan
                  </button>
                  <Link className="text-link" to="/generating">
                    Open the sample and replace it
                  </Link>
                  <Link className="text-link" to="/itinerary">
                    Return to the open itinerary to save it
                  </Link>
                </div>
              ) : null}
              <p className="review-sample-note">
                Sample stops and costs are illustrative. Check current travel details before using
                them for a trip.
              </p>
            </>
          ) : null}
          <div className="review-draft-note">
            <h3>Not saved yet</h3>
            <p>
              Your outline stays available while you move around the site. Refreshing, closing, or{' '}
              {isDemo ? 'leaving guest mode' : 'signing out'} clears it.
            </p>
            <Link className="text-link" to="/workspace">
              Your workspace
            </Link>
          </div>
          {isDemo ? (
            <details className="presentation-options">
              <summary>Presentation options</summary>
              <Link className="text-link" to="/generating?example=error">
                Preview the retry screen
              </Link>
            </details>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
