import { Link, Navigate } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { allActivities, cents, estimate, money } from '../planner/model';
import { dateLabel } from '../trips';

export function Itinerary() {
  const { plan } = usePlanner();
  if (!plan) return <Navigate to="/workspace" replace />;
  const total = estimate(allActivities(plan)),
    currency = plan.details.currency_code;
  return (
    <PlanLayout section="overview">
      <div className="overview-intro">
        <div>
          <p className="eyebrow">YOUR DAYS AT A GLANCE</p>
          <h2>A plan with room to breathe.</h2>
          <p>Open a day to see its stops, map sketch, and estimated costs.</p>
        </div>
        <div className="trip-total">
          <span>{total.unknown ? 'Known estimate' : 'Trip estimate'}</span>
          <strong data-testid="itinerary-total">{money(total.known, currency)}</strong>
          <small>
            of {money(cents(plan.details.budget_amount), currency)} budget
            {total.unknown ? ` · ${total.unknown} unknown costs` : ''}
          </small>
        </div>
      </div>
      <div className="day-cards">
        {plan.days.map((day, index) => {
          const cost = estimate(day.activities);
          return (
            <Link key={day.day_date} to={`/itinerary/day/${index + 1}`} className="day-card">
              <div className="day-card-top">
                <span>DAY {index + 1}</span>
                <span>{dateLabel(day.day_date)}</span>
              </div>
              <h3>{day.day_title}</h3>
              <p>
                {day.activities.length} stops · {day.activities[0]?.start_time} –{' '}
                {day.activities.at(-1)?.end_time}
              </p>
              <ul>
                {day.activities.slice(0, 3).map((activity) => (
                  <li key={activity.activity_id}>{activity.title}</li>
                ))}
              </ul>
              <div className="day-card-bottom">
                <strong>
                  {money(cost.known, currency)}
                  {cost.unknown ? ' + unknown costs' : ''}
                </strong>
                <span>View day →</span>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="planning-note">
        <span aria-hidden="true">↗</span>
        <p>
          All prices, timings, and map locations are illustrative. Opening hours and availability
          have not been checked. <Link to="/budget">Review the budget estimate</Link>.
        </p>
      </div>
    </PlanLayout>
  );
}
