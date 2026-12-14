import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { usePlanner } from './context';
import { DayMap } from './DayMap';
import { TripChat } from './TripChat';
import { durationLabel, estimate, money, minutes } from './model';
import { sourcePlace } from './curated';
import { googlePlaceUrl } from './google-maps';
import { dateLabel } from '../trips';

export function ItineraryPreview() {
  const { plan } = usePlanner();
  const [query] = useSearchParams();
  const requestedDay = Number(query.get('day') ?? 1);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(Number.isInteger(requestedDay) && requestedDay > 0 ? requestedDay - 1 : 0);
  }, [requestedDay]);
  const [selected, setSelected] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(() => matchMedia('(min-width: 1101px)').matches);
  const title = useRef<HTMLHeadingElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== '#trip-preview' && hash !== '#trip-chat' && hash !== '#preview-map') return;
    if (hash === '#preview-map') setMapOpen(true);
    const frame = requestAnimationFrame(() => {
      if (hash === '#preview-map') {
        document.getElementById('preview-map')?.scrollIntoView({ block: 'start' });
      } else if (hash === '#trip-chat') {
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
          <h2 id="preview-title" ref={title} tabIndex={-1}>
            Your itinerary
          </h2>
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
      <div className="preview-workspace" data-map={mapOpen}>
        <div className="preview-schedule">
          <div className="preview-day-heading">
            <div>
              <h3>{day.day_title}</h3>
              <p>
                {day.activities.length} stops · {costLabel}
              </p>
            </div>
            <button
              className="button secondary map-toggle"
              type="button"
              aria-expanded={mapOpen}
              aria-controls="preview-map"
              onClick={() => {
                setMapOpen((v) => !v);
              }}
            >
              {' '}
              {mapOpen ? 'Hide map' : 'Show map'}{' '}
            </button>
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
                        {n > 0 &&
                        activity.travel_minutes_before != null &&
                        activity.travel_minutes_before > 0 ? (
                          <p className="preview-transfer">
                            ↳ {activity.travel_minutes_before} min travel ·{' '}
                            {plan.planning?.routes === 'checked' ? 'route checked' : 'estimate'}
                          </p>
                        ) : null}
                        {plan.planning?.method === 'ai' &&
                        activity.notes.match(/AI suggestion: ([^\n]+)/)?.[1] ? (
                          <p className="preview-fit">
                            {activity.notes.match(/AI suggestion: ([^\n]+)/)![1]}
                          </p>
                        ) : null}
                        {sourcePlace(activity) ? (
                          <a
                            className="text-link venue-source"
                            href={sourcePlace(activity)!.source}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Venue info ↗
                          </a>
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
              <p>Ask below to add a known place to this day.</p>
            </div>
          )}
          <p className="preview-schedule-note">
            Hours and unpriced items need confirmation. Map directions include pinned stops only.
          </p>
        </div>
        <aside className="preview-map" id="preview-map" hidden={!mapOpen}>
          <div className="preview-map-content">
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
          </div>
        </aside>
      </div>
      <TripChat
        key={plan.id}
        dayNumber={dayIndex + 1}
        onApplied={(targetDay) => {
          if (targetDay) setIndex(targetDay - 1);
          requestAnimationFrame(() => {
            title.current?.focus({ preventScroll: true });
            document.getElementById('trip-preview')?.scrollIntoView({ block: 'start' });
          });
        }}
      />
    </section>
  );
}
