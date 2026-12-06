import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { cityLabel, dateLabel } from '../trips';
import { budgetGuide } from '../trip-budget';
import { TripSteps } from '../components/TripSteps';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { isDemo } from '../config';
import { canUseRome, romeDetails } from '../demo/rome';

export function TripReview() {
  const { user } = useAuth();
  const { reviewed, workKept } = useTripDraft();
  const { plan, hasChanges } = usePlanner();
  const [pending, setPending] = useState<'manual' | 'sample' | null>(null);
  const navigate = useNavigate();
  const [query] = useSearchParams();
  if (!user) return <Navigate to="/login" replace />;
  if (!reviewed) return <Navigate to="/trips/new" replace />;
  const budget = budgetGuide(
    reviewed.budget_amount,
    { code: reviewed.currency_code },
    reviewed.day_count,
  )!;
  const sample = romeDetails(),
    usingExample = query.get('sample') === 'rome' && canUseRome(reviewed);
  function go(mode: 'manual' | 'sample') {
    if (plan && hasChanges) setPending(mode);
    else navigate(`/generating?mode=${mode}`);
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
        <h1>Review trip details</h1>
        <p>Check your destination, dates and budget before opening the itinerary.</p>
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
          <h2>
            {isDemo
              ? usingExample
                ? 'Explore the Rome itinerary'
                : 'Start planning the days'
              : 'Your trip outline'}
          </h2>
          <p>
            {isDemo
              ? usingExample
                ? 'The example includes places, times and illustrative costs. Your chosen dates and budget will be used.'
                : 'Create an empty day for each date, then add the places you want to visit. You can save an unfinished draft and return to it later.'
              : 'These details are checked. You can continue editing the outline or return to your workspace.'}
          </p>
          {isDemo ? (
            <>
              <button
                className="button preview-itinerary"
                onClick={() => go(usingExample ? 'sample' : 'manual')}
              >
                {usingExample ? 'Open Rome example' : 'Create itinerary'}{' '}
                <span aria-hidden="true">→</span>
              </button>
              <div className="review-alternative">
                {usingExample ? (
                  <button className="text-button" onClick={() => go('manual')}>
                    Start with empty days instead
                  </button>
                ) : (
                  <>
                    <p>Want to try an existing itinerary first?</p>
                    <button className="text-button" onClick={() => go('sample')}>
                      Open Rome example
                    </button>
                    <p className="field-hint">
                      {sample.day_count} days ·{' '}
                      {
                        budgetGuide(
                          sample.budget_amount,
                          { code: sample.currency_code },
                          sample.day_count,
                        )!.total
                      }{' '}
                      budget. Your current outline will be kept separately.
                    </p>
                  </>
                )}
              </div>
            </>
          ) : null}
          <div className="review-draft-note">
            <h3>Trip details</h3>
            <p>
              {isDemo
                ? workKept
                  ? 'Your working details are kept in this tab, including when you refresh. Save the itinerary to keep a copy after leaving guest mode.'
                  : 'Browser storage is blocked. Keep this tab open until you have saved or downloaded your itinerary.'
                : 'Your outline stays available while you move around the site. Refreshing, closing or signing out clears it.'}
            </p>
            <Link className="text-link" to="/workspace">
              Your workspace
            </Link>
          </div>
        </aside>
      </div>
      <ConfirmDialog
        open={pending !== null}
        title="Replace the open itinerary?"
        confirmLabel="Replace itinerary"
        cancelLabel="Keep editing"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const mode = pending;
          setPending(null);
          if (mode) navigate(`/generating?mode=${mode}`);
        }}
      >
        <p>
          The open itinerary has unsaved changes. Replacing it will discard that working version.
          Saved copies will stay in My trips.
        </p>
        <Link className="text-link" to="/itinerary" onClick={() => setPending(null)}>
          Return to the open itinerary
        </Link>
      </ConfirmDialog>
    </section>
  );
}
