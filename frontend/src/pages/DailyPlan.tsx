import { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { DayMap } from '../planner/DayMap';
import { cents, estimate, money, minutes } from '../planner/model';
import { dateLabel } from '../trips';

export function DailyPlan() {
  const { plan } = usePlanner();
  const { dayNumber } = useParams();
  const [query] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const index = Number(dayNumber) - 1;
  useEffect(() => setSelected(null), [dayNumber]);
  if (!plan) return <Navigate to="/workspace" replace />;
  const day = Number.isInteger(index) ? plan.days[index] : undefined;
  if (!day) return <Navigate to="/itinerary" replace />;
  const total = estimate(day.activities),
    currency = plan.details.currency_code;
  return (
    <PlanLayout section="day">
      <div className="day-switcher" aria-label="Choose a day">
        {plan.days.map((item, i) => (
          <Link
            className={i === index ? 'active' : ''}
            key={item.day_date}
            to={`/itinerary/day/${i + 1}`}
            aria-current={i === index ? 'page' : undefined}
          >
            Day {i + 1}
            <span>{dateLabel(item.day_date)}</span>
          </Link>
        ))}
      </div>
      <div className="daily-title">
        <div>
          <p className="eyebrow">DAY {index + 1}</p>
          <h2>{day.day_title}</h2>
          <p>
            {money(total.known, currency)}
            {total.unknown ? ` + ${total.unknown} unknown estimates` : ' estimated'}
          </p>
        </div>
        <Link className="button secondary" to={`/itinerary/day/${index + 1}/edit`}>
          Edit this day
        </Link>
      </div>
      <div className="daily-grid">
        <ol className="schedule-list">
          {day.activities.map((activity, i) => {
            const cost = estimate([activity]);
            return (
              <li
                key={activity.activity_id}
                className={selected === activity.activity_id ? 'selected' : ''}
              >
                <span className="schedule-number">{i + 1}</span>
                <div className="schedule-stop">
                  <button
                    className="stop-heading"
                    onClick={() => setSelected(activity.activity_id)}
                    aria-pressed={selected === activity.activity_id}
                  >
                    <span className="stop-time">
                      {activity.start_time} – {activity.end_time}
                    </span>
                    <strong>{activity.title}</strong>
                  </button>
                  <p>
                    {activity.place?.name ?? 'Location not added'} ·{' '}
                    {minutes(activity.end_time) - minutes(activity.start_time)} minutes
                  </p>
                  <div className="stop-meta">
                    <span>
                      {activity.travel_minutes_before === null
                        ? 'Travel time unknown'
                        : `${activity.travel_minutes_before} min travel before this stop`}
                    </span>
                    <strong>
                      {money(cost.known, currency)}
                      {cost.unknown ? ' + unknown costs' : ''}
                    </strong>
                  </div>
                  <details>
                    <summary>Activity details</summary>
                    <p>{activity.notes}</p>
                    <ul>
                      {activity.costs.map((cost) => (
                        <li key={cost.category}>
                          {cost.category === 'local_travel'
                            ? 'Local travel'
                            : cost.category === 'food'
                              ? 'Food'
                              : 'Activity'}
                          :{' '}
                          {cost.estimated_amount === null
                            ? 'Unknown'
                            : money(cents(cost.estimated_amount), currency)}
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              </li>
            );
          })}
        </ol>
        <aside className="daily-map-panel">
          <DayMap
            activities={day.activities}
            selected={selected}
            onSelect={setSelected}
            unavailable={query.get('map') === 'unavailable'}
          />
        </aside>
      </div>
    </PlanLayout>
  );
}
