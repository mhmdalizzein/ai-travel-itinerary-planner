import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { usePlanner } from './context';
import { DayMap } from './DayMap';
import { TripChat } from './TripChat';
import { durationLabel, estimate, money, minutes } from './model';
import { googlePlaceUrl } from './google-maps';
import { dateLabel } from '../trips';

export function ItineraryPreview() {
  const { plan } = usePlanner();
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(() => matchMedia('(min-width: 1101px)').matches);
  const title = useRef<HTMLHeadingElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== '#trip-preview' && hash !== '#trip-chat') return;
    const frame = requestAnimationFrame(() => {
      if (hash === '#trip-chat') {
        document.getElementById('trip-chat-title')?.focus({ preventScroll: true });
        document.getElementById('trip-chat')?.scrollIntoView({ block: 'start' });
      } else {
        title.current?.focus({ preventScroll: true });
        document.getElementById('trip-preview')?.scrollIntoView({ block: 'start' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  if (!plan) return null;
  const day = plan.days[Math.min(index, plan.days.length - 1)];
  const dayIndex = plan.days.indexOf(day);
  const total = estimate(day.activities);
  const costLabel =
    total.unknown && !total.known
      ? 'Prices to confirm'
      : `${money(total.known, plan.details.currency_code)}${total.unknown ? ' + missing prices' : ' estimated'}`;
  return (
    <section className="itinerary-preview" id="trip-preview" aria-labelledby="preview-title">
      <div className="preview-heading">
        <div>
          <span className="section-kicker">Your itinerary is ready</span>
          <h2 id="preview-title" ref={title} tabIndex={-1}>
            {plan.details.destination.city_name}: your day-by-day preview
          </h2>
          <p>Read the schedule, see the route, or ask for a change below.</p>
        </div>
        <a className="button secondary" href="#trip-chat">
          Ask for a change ↓
        </a>
      </div>
      <div className="preview-day-tabs" role="group" aria-label="Preview a day">
        {plan.days.map((d, n) => (
          <button
            type="button"
            key={d.day_date}
            aria-pressed={dayIndex === n}
            onClick={() => {
              setIndex(n);
              setSelected(null);
            }}
          >
            <strong>Day {n + 1}</strong>
            <span>{dateLabel(d.day_date)}</span>
          </button>
        ))}
      </div>
      <div className="preview-workspace">
        <div className="preview-schedule">
          <div className="preview-day-heading">
            <div>
              <h3>{day.day_title}</h3>
              <p>
                {day.activities.length} stops · {costLabel}
              </p>
            </div>
            <button
              className="text-button"
              type="button"
              onClick={() => {
                setMapOpen(true);
                requestAnimationFrame(() =>
                  document.getElementById('preview-map')?.scrollIntoView({ block: 'start' }),
                );
              }}
            >
              Map & directions ↓
            </button>
            <Link className="text-link" to={`/itinerary/day/${dayIndex + 1}/edit`}>
              Manual editor →
            </Link>
          </div>
          {day.activities.length ? (
            <table className="preview-table">
              <caption className="visually-hidden">Day {dayIndex + 1} schedule</caption>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Your plan</th>
                  <th scope="col">Estimate</th>
                </tr>
              </thead>
              <tbody>
                {day.activities.map((activity, n) => {
                  const cost = estimate([activity]);
                  const url = googlePlaceUrl(activity.place, plan.details.destination.city_name);
                  return (
                    <tr
                      key={activity.activity_id}
                      id={`preview-stop-${activity.activity_id}`}
                      tabIndex={-1}
                      className={selected === activity.activity_id ? 'selected' : ''}
                    >
                      <th scope="row">
                        <time>{activity.start_time}</time>
                        <span>to {activity.end_time}</span>
                      </th>
                      <td>
                        <div className="preview-stop-name">
                          <span className="location-number">{n + 1}</span>
                          <strong>{activity.title}</strong>
                        </div>
                        <p>
                          {activity.place?.name ?? 'Free time · choose a place nearby'} ·{' '}
                          {durationLabel(minutes(activity.end_time) - minutes(activity.start_time))}
                        </p>
                        {n > 0 && activity.travel_minutes_before != null ? (
                          <p className="preview-transfer">
                            ↳ {activity.travel_minutes_before} min travel ·{' '}
                            {plan.planning?.routes === 'checked' ? 'route checked' : 'estimate'}
                          </p>
                        ) : null}
                        {url ? (
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            Google Maps ↗
                          </a>
                        ) : null}
                      </td>
                      <td className="preview-price" data-label="Estimate">
                        {cost.unknown && !cost.known
                          ? 'To confirm'
                          : `${money(cost.known, plan.details.currency_code)}${cost.unknown ? ' + pending' : ''}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="empty-day">
              <h3>This day is open</h3>
              <p>Add a stop in the manual editor. We won’t invent places to fill the date.</p>
              <Link className="button secondary" to={`/itinerary/day/${dayIndex + 1}/edit`}>
                Add an activity
              </Link>
            </div>
          )}
          <p className="preview-schedule-note">
            Hours and unpriced items need confirmation. Map directions include pinned stops only.
          </p>
        </div>
        <aside className="preview-map" id="preview-map">
          <details open={mapOpen} onToggle={(event) => setMapOpen(event.currentTarget.open)}>
            <summary>Day {dayIndex + 1} map & directions</summary>
            {mapOpen ? (
              <DayMap
                key={day.day_date}
                city={plan.details.destination.city_name}
                activities={day.activities}
                selected={selected}
                onSelect={(id) => {
                  setSelected(id);
                  requestAnimationFrame(() => {
                    const stop = document.getElementById(`preview-stop-${id}`);
                    stop?.focus({ preventScroll: true });
                    stop?.scrollIntoView({ block: 'center' });
                  });
                }}
              />
            ) : (
              <p>Open the map to see numbered stops and Google Maps walking directions.</p>
            )}
          </details>
        </aside>
      </div>
      <TripChat
        key={plan.id}
        dayNumber={dayIndex + 1}
        onApplied={() => {
          requestAnimationFrame(() => {
            title.current?.focus({ preventScroll: true });
            document.getElementById('trip-preview')?.scrollIntoView({ block: 'start' });
          });
        }}
      />
    </section>
  );
}
