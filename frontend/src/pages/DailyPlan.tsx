import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { DayNavigation } from '../planner/DayNavigation';
import { DayMap } from '../planner/DayMap';
import { googlePlaceUrl, googleWalkingRoutes } from '../planner/google-maps';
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
  const { hash } = useLocation();
  const [view, setView] = useState<'schedule' | 'map'>(
    hash === '#day-locations' ? 'map' : 'schedule',
  );
  const [wide, setWide] = useState(() => matchMedia('(min-width: 1101px)').matches);
  useEffect(() => {
    const media = matchMedia('(min-width: 1101px)');
    const resize = () => setWide(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    if (hash !== '#day-locations' && hash !== '#day-schedule') return;
    setView(hash === '#day-locations' ? 'map' : 'schedule');
    const frame = requestAnimationFrame(() => {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);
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
  const dailyCostLabel =
    total.unknown && total.known === 0
      ? 'Prices to confirm'
      : `${money(total.known, currency)}${total.unknown ? ' + prices to confirm' : ' estimated'}`;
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
              ? `${day.activities.length} stops · ${dailyCostLabel}`
              : 'Your day is ready to plan'}
          </p>
        </div>
        <Link className="button secondary" to={`/itinerary/day/${index + 1}/edit`}>
          {day.activities.length ? 'Edit this day' : 'Add the first activity'}
        </Link>
      </div>
      {day.activities.length ? (
        <div className="day-view-links" role="group" aria-label="Day view">
          <button
            type="button"
            aria-pressed={view === 'schedule'}
            aria-controls="day-schedule"
            onClick={() => setView('schedule')}
          >
            Schedule
          </button>
          <button
            type="button"
            aria-pressed={view === 'map'}
            aria-controls="day-locations"
            onClick={() => setView('map')}
          >
            Map & directions
          </button>
        </div>
      ) : null}
      {day.activities.length ? (
        <div className="daily-grid" data-view={view}>
          <ol className="schedule-list" id="day-schedule" aria-label="Day schedule">
            {day.activities.map((activity, i) => {
              const cost = estimate([activity]);
              const placeLink = googlePlaceUrl(activity.place, plan.details.destination.city_name);
              const leg = i > 0 && googleWalkingRoutes([day.activities[i - 1], activity])[0];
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
                      Free time · {durationLabel(gap)} between stops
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
                          {i === 0
                            ? 'Start your day here'
                            : activity.travel_minutes_before === null
                              ? 'Travel time to confirm'
                              : `${activity.travel_minutes_before} min travel · ${plan.planning?.routes === 'checked' ? 'route checked' : 'estimate'}`}
                        </span>
                        <strong>
                          {cost.unknown && cost.known === 0
                            ? 'Price to confirm'
                            : `${money(cost.known, currency)}${cost.unknown ? ' + prices to confirm' : ''}`}
                        </strong>
                      </div>
                      {placeLink ? (
                        <div className="stop-map-actions">
                          <a href={placeLink} target="_blank" rel="noopener noreferrer">
                            View place in Google Maps ↗
                          </a>
                          {leg ? (
                            <a href={leg.href} target="_blank" rel="noopener noreferrer">
                              Walk here from stop {i} ↗
                            </a>
                          ) : null}
                        </div>
                      ) : (
                        <p className="location-missing">
                          No pinned location. Add one in Edit this day to include it on the route.
                        </p>
                      )}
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
          <aside className="daily-map-panel" id="day-locations">
            {wide || view === 'map' ? (
              <DayMap
                activities={day.activities}
                city={plan.details.destination.city_name}
                selected={selected}
                onSelect={(id) => {
                  setSelected(id);
                  if (!wide) setView('schedule');
                  requestAnimationFrame(() => {
                    const stop = document.getElementById(`stop-${id}`);
                    stop?.focus({ preventScroll: true });
                    if (matchMedia('(max-width: 1100px)').matches)
                      stop?.scrollIntoView({ block: 'center' });
                  });
                }}
                unavailable={query.get('map') === 'unavailable'}
              />
            ) : null}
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
