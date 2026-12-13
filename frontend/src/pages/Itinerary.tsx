import { ItineraryPreview } from '../planner/ItineraryPreview';
import { useUnsavedForm } from '../components/UnsavedForms';
import { Link } from 'react-router-dom';
import { useRef, useState } from 'react';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { PlanningSummary } from '../planner/PlanningSummary';
import {
  allActivities,
  cents,
  estimate,
  isSample,
  money,
  planText,
  unplannedDays,
} from '../planner/model';
import { dateLabel } from '../trips';
import { downloadFile } from '../planner/download';

export function Itinerary() {
  const { plan, setPlan } = usePlanner();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const titleInput = useRef<HTMLInputElement>(null);
  useUnsavedForm(renaming && name !== (plan?.title ?? ''));
  if (!plan) return <EmptyPlan />;
  const activities = allActivities(plan),
    total = estimate(activities),
    currency = plan.details.currency_code,
    missing = unplannedDays(plan);
  return (
    <PlanLayout section="overview">
      <ItineraryPreview />
      <section className="itinerary-guide" aria-labelledby="itinerary-guide-title">
        <div>
          <span className="section-kicker">Full trip overview</span>
          <h2 id="itinerary-guide-title">
            {missing === plan.days.length
              ? 'Add your first stop'
              : `Explore ${plan.details.destination.city_name}, day by day`}
          </h2>
          <p>
            Choose a day to see its schedule and map. Follow the walking route, edit any stop, then
            save your trip.
          </p>
        </div>
        <Link className="button" to="/itinerary/day/1">
          {missing === plan.days.length ? 'Plan day 1' : 'View day 1'} →
        </Link>
      </section>
      <div className="overview-toolbar">
        <h2>Trip overview</h2>
        <div className="small-actions">
          <button
            className="text-button"
            onClick={() => {
              setName(plan.title);
              setRenaming(true);
              requestAnimationFrame(() => titleInput.current?.focus());
            }}
          >
            Rename trip
          </button>
          <button
            className="text-button"
            onClick={() =>
              downloadFile(
                `${plan.details.destination.city_name.toLowerCase()}-itinerary.txt`,
                planText(plan),
              )
            }
          >
            Download itinerary
          </button>
        </div>
      </div>
      {renaming ? (
        <form
          className="rename-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || name.trim().length > 120) {
              setError('Use a trip name of 1–120 characters.');
              return;
            }
            setPlan({ ...plan, title: name.trim() });
            setRenaming(false);
            setError('');
          }}
        >
          <div className="field">
            <label htmlFor="trip-name">Trip name</label>
            <input
              id="trip-name"
              ref={titleInput}
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              aria-describedby={error ? 'trip-name-error' : undefined}
            />
            {error ? (
              <p id="trip-name-error" className="field-error">
                {error}
              </p>
            ) : null}
          </div>
          <div className="action-row">
            <button className="button" type="submit">
              Update name
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                setRenaming(false);
                setError('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      <div className="trip-facts">
        <div>
          <span>Duration</span>
          <strong>
            {plan.days.length} {plan.days.length === 1 ? 'day' : 'days'}
          </strong>
        </div>
        <div>
          <span>Stops planned</span>
          <strong>{activities.length}</strong>
        </div>
        <div>
          <span>{total.unknown || missing ? 'Known estimate' : 'Trip estimate'}</span>
          <strong data-testid="itinerary-total">
            {plan.planning && total.unknown && total.known === 0
              ? 'Prices to confirm'
              : money(total.known, currency)}
          </strong>
          <small>of {money(cents(plan.details.budget_amount), currency)} budget</small>
        </div>
      </div>
      {missing ? (
        <div className="unfinished-note">
          <h3>
            {missing === plan.days.length
              ? 'Start with a stop for each day'
              : `${missing} ${missing === 1 ? 'day still needs' : 'days still need'} a plan`}
          </h3>
          <p>You can save this draft now and add the remaining stops later.</p>
        </div>
      ) : null}
      <div className="day-cards">
        {plan.days.map((day, index) => {
          const cost = estimate(day.activities);
          return (
            <Link
              key={day.day_date}
              to={`/itinerary/day/${index + 1}`}
              className={`day-card ${!day.activities.length ? 'unplanned-day' : ''}`}
            >
              <div className="day-card-top">
                <span>Day {index + 1}</span>
                <time dateTime={day.day_date}>{dateLabel(day.day_date)}</time>
              </div>
              <h3>{day.day_title}</h3>
              <p>
                {day.activities.length
                  ? `${day.activities.length} stops · ${day.activities[0].start_time}–${day.activities.at(-1)!.end_time}`
                  : 'No stops added yet'}
              </p>
              <ul>
                {day.activities.slice(0, 3).map((a) => (
                  <li key={a.activity_id}>{a.title}</li>
                ))}
              </ul>
              <div className="day-card-bottom">
                <strong>
                  {day.activities.length
                    ? plan.planning && cost.unknown && cost.known === 0
                      ? 'Prices to confirm'
                      : `${money(cost.known, currency)}${cost.unknown ? ' + unknown' : ''}`
                    : 'Add your first stop'}
                </strong>
                <span className="day-card-action">View day {index + 1} & route →</span>
              </div>
            </Link>
          );
        })}
      </div>
      <PlanningSummary />
      <div className="overview-bottom">
        <section>
          <h3>Interests</h3>
          <ul className="simple-tags">
            {plan.details.interests.map((i) => (
              <li key={i.interest_id}>{i.name}</li>
            ))}
          </ul>
        </section>
        <p className="planning-note">
          {isSample(plan)
            ? 'This example uses illustrative prices, timings and locations. Check current details before travelling.'
            : 'Prices are your estimates. Check opening hours, availability and travel times before travelling.'}
          {total.unknown ? ` ${total.unknown} estimates are still missing.` : ''}{' '}
          <Link to="/budget">Review costs</Link>
        </p>
      </div>
    </PlanLayout>
  );
}
