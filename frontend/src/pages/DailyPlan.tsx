import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { DayNavigation } from '../planner/DayNavigation';
import { DayMap } from '../planner/DayMap';
import { sourcePlace } from '../planner/curated';
import { cents, categoryNames, durationLabel, estimate, money, minutes } from '../planner/model';
import { dateLabel } from '../trips';
export function DailyPlan() {
  const { dayNumber } = useParams();
  return <DayContent key={dayNumber} dayNumber={dayNumber} />;
}
function DayContent({ dayNumber }: { dayNumber?: string }) {
  const { plan } = usePlanner();
  const [query] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  if (!plan) return <EmptyPlan />;
  const index = Number(dayNumber) - 1,
    day = Number.isInteger(index) ? plan.days[index] : undefined;
  if (!day)
    return (
      <PlanLayout section="day">
        <div className="empty-state">
          <h2>Day not found</h2>
          <p>Choose a day from this itinerary.</p>
          <Link className="button secondary" to="/itinerary">
            Back to the overview
          </Link>
        </div>
      </PlanLayout>
    );
  const total = estimate(day.activities),
    currency = plan.details.currency_code;
  return (
    <PlanLayout section="day">
      <DayNavigation plan={plan} />
      <div className="daily-title">
        <div>
          <p className="section-kicker">
            Day {index + 1} · {dateLabel(day.day_date)}
          </p>
          <h2>{day.day_title}</h2>
          <p>
            {day.activities.length
              ? `${day.activities.length} stops · ${money(total.known, currency)}${total.unknown ? ' + unknown costs' : ' estimated'}`
              : 'Your day is ready to plan'}
          </p>
        </div>
        <Link className="button secondary" to={`/itinerary/day/${index + 1}/edit`}>
          {day.activities.length ? 'Edit this day' : 'Add the first activity'}
        </Link>
      </div>
      {day.activities.length ? (
        <div className="daily-grid">
          <ol className="schedule-list">
            {day.activities.map((activity, i) => {
              const cost = estimate([activity]);
              const gap = i
                ? minutes(activity.start_time) -
                  minutes(day.activities[i - 1].end_time) -
                  (activity.travel_minutes_before ?? 0)
                : 0;
              return (
                <li
                  key={activity.activity_id}
                  id={`stop-${activity.activity_id}`}
                  className={selected === activity.activity_id ? 'selected' : ''}
                  tabIndex={-1}
                >
                  {gap >= 30 ? (
                    <p className="schedule-gap">
                      {durationLabel(gap)} between stops
                      {activity.travel_minutes_before === null ? ' · travel time not set' : ''}
                    </p>
                  ) : null}
                  <div className="schedule-row">
                    <span className="schedule-number">{i + 1}</span>
                    <div className="schedule-stop">
                      <button
                        className="stop-heading"
                        onClick={() => setSelected(activity.activity_id)}
                        aria-pressed={selected === activity.activity_id}
                      >
                        <span className="stop-time">
                          <time>{activity.start_time}</time>–<time>{activity.end_time}</time>
                        </span>
                        <strong>{activity.title}</strong>
                      </button>
                      <p>
                        {activity.place?.name ?? 'Place not added'} ·{' '}
                        {durationLabel(minutes(activity.end_time) - minutes(activity.start_time))}
                      </p>
                      <div className="stop-meta">
                        <span>
                          {activity.travel_minutes_before === null
                            ? 'Travel time not set'
                            : `${activity.travel_minutes_before} min travel before this stop`}
                        </span>
                        <strong>
                          {money(cost.known, currency)}
                          {cost.unknown ? ' + unknown' : ''}
                        </strong>
                      </div>
                      {sourcePlace(activity) ? (
                        <a
                          className="text-link venue-source"
                          href={sourcePlace(activity)!.source}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Place information & opening-hour links ↗
                        </a>
                      ) : null}
                      <details className="stop-details">
                        <summary>Notes and costs</summary>
                        {activity.notes ? <p>{activity.notes}</p> : <p>No notes added.</p>}
                        <dl>
                          {activity.costs.map((c) => (
                            <div key={c.category}>
                              <dt>{categoryNames[c.category]}</dt>
                              <dd>
                                {c.estimated_amount === null
                                  ? 'Not estimated'
                                  : money(cents(c.estimated_amount), currency)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                        {activity.place ? (
                          <a
                            className="text-link"
                            href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(`${activity.place.name}, ${plan.details.destination.city_name}`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Find this place on OpenStreetMap ↗
                          </a>
                        ) : null}
                      </details>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <aside className="daily-map-panel">
            <DayMap
              activities={day.activities}
              selected={selected}
              onSelect={(id) => {
                setSelected(id);
                requestAnimationFrame(() => {
                  const stop = document.getElementById(`stop-${id}`);
                  stop?.focus({ preventScroll: true });
                  if (matchMedia('(max-width: 800px)').matches)
                    stop?.scrollIntoView({ block: 'center' });
                });
              }}
              unavailable={query.get('map') === 'unavailable'}
            />
          </aside>
        </div>
      ) : (
        <div className="empty-day">
          <h3>No activities yet</h3>
          <p>
            Add a visit, meal or other stop. You can leave estimates blank until you know the price.
          </p>
          <Link className="text-link" to={`/itinerary/day/${index + 1}/edit`}>
            Plan this day →
          </Link>
        </div>
      )}
      <div className="day-previous-next">
        {index > 0 ? (
          <Link className="text-link" to={`/itinerary/day/${index}`}>
            ← Day {index}
          </Link>
        ) : (
          <span />
        )}
        {index < plan.days.length - 1 ? (
          <Link className="text-link" to={`/itinerary/day/${index + 2}`}>
            Day {index + 2} →
          </Link>
        ) : (
          <Link className="text-link" to="/budget">
            Review budget →
          </Link>
        )}
      </div>
    </PlanLayout>
  );
}
