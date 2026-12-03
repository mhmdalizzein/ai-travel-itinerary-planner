import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTripDraft } from '../trip-draft';
import { cityLabel, dateLabel } from '../trips';
import { isDemo } from '../config';
import { canUseRome } from '../demo/rome';

export function TripReview() {
  const { user } = useAuth();
  const { reviewed } = useTripDraft();
  if (!user) return <Navigate to="/login" replace />;
  if (!reviewed) return <Navigate to="/trips/new" replace />;
  const currency = reviewed.currency_code;
  const budget = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
  }).format(Number(reviewed.budget_amount));
  return (
    <section className="trip-page review-page">
      <Link to="/trips/new" className="back-link">
        ← Back to your details
      </Link>
      <div className="trip-heading">
        <p className="eyebrow">THE OUTLINE OF YOUR TRIP</p>
        <h1>A little closer to {reviewed.destination.city_name}.</h1>
        <p>Your details are checked. Take a moment to look them over.</p>
      </div>
      <div className="review-layout">
        <section className="review-card" aria-labelledby="review-title">
          <div className="panel-heading">
            <h2 id="review-title">Your trip details</h2>
            <span>Unsaved draft</span>
          </div>
          <dl className="review-details">
            <div>
              <dt>Destination</dt>
              <dd>{cityLabel(reviewed.destination)}</dd>
            </div>
            <div>
              <dt>Travel dates</dt>
              <dd>
                {dateLabel(reviewed.start_date)} — {dateLabel(reviewed.end_date)}
                <span className="detail-subline">
                  {reviewed.day_count} {reviewed.day_count === 1 ? 'day' : 'days'} · One traveler
                </span>
              </dd>
            </div>
            <div>
              <dt>Total budget</dt>
              <dd>
                {budget}
                <span className="detail-subline">Activities, food, and local travel</span>
              </dd>
            </div>
            <div>
              <dt>Your interests</dt>
              <dd>
                <ul className="review-interests">
                  {reviewed.interests.map((interest) => (
                    <li key={interest.interest_id}>{interest.name}</li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
          <Link className="button secondary" to="/trips/new">
            Edit details
          </Link>
        </section>
        <aside className="review-next">
          <p className="eyebrow">YOUR STARTING POINT</p>
          <h2>The details are in place.</h2>
          <p>
            {isDemo
              ? canUseRome(reviewed)
                ? 'Preview the three-day Rome itinerary using these dates and this budget. Travel data comes from the approved storyboard example.'
                : 'Your details are valid. This frontend preview includes a three-day Rome example in EUR so you can explore the remaining screens.'
              : 'This is your trip outline. An itinerary hasn’t been created or saved yet.'}
          </p>
          <p>
            You can edit the details or return to your workspace. Your draft will stay available
            until you refresh, close the page, or sign out.
          </p>
          <Link className="button secondary" to="/workspace">
            Your workspace
          </Link>
          {isDemo ? (
            <>
              <Link className="button preview-itinerary" to="/generating">
                {canUseRome(reviewed) ? 'Preview this itinerary' : 'Explore the Rome example'}{' '}
                <span aria-hidden="true">→</span>
              </Link>
              <p className="field-hint">
                Uses sample data. No AI service is called; no bookings are made.
              </p>
              <details className="presentation-options">
                <summary>Presentation options</summary>
                <Link className="text-link" to="/generating?example=error">
                  Preview the retry screen
                </Link>
              </details>
            </>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
