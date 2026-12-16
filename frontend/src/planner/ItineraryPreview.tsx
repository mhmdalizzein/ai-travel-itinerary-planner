import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { usePlanner } from './context';
import { DayMap } from './DayMap';
import { TripChat } from './TripChat';
import { coordinates, durationLabel, estimate, money, minutes, type Plan } from './model';
import { sourcePlace } from './curated';
import { googlePlaceUrl } from './google-maps';
import { stayName, stayLeg } from './stay';
import { useTripWeather, weatherLine } from './weather';
import { dateLabel } from '../trips';
import { useAuth } from '../auth';
import { StopRating, useStopRatings } from './ratings';

/** The day-by-day itinerary. With `shared`, it shows someone else's trip read-only. */
export function ItineraryPreview({ shared }: { shared?: Plan } = {}) {
  const { plan: own } = usePlanner();
  const plan = shared ?? own;
  const [query] = useSearchParams();
  const requestedDay = Number(query.get('day') ?? 1);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(Number.isInteger(requestedDay) && requestedDay > 0 ? requestedDay - 1 : 0);
  }, [requestedDay]);
  const [selected, setSelected] = useState<string | null>(null);
  // A stop picked on the map scrolls its row into view; the row that lands under a still
  // pointer must not take the selection, so hover waits until the scroll has settled.
  const hoverPausedUntil = useRef(0);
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
  const weather = useTripWeather(
    plan?.details.destination.destination_id ?? 0,
    plan?.details.start_date ?? '',
    plan?.details.end_date ?? '',
  );
  const { user } = useAuth();
  // Ratings belong to a saved trip in the traveller's own account.
  const canRate = Boolean(!shared && user && own?.saved_at);
  const ratings = useStopRatings(own?.id ?? '', canRate);
  if (!plan) return null;
  const day = plan.days[Math.min(index, plan.days.length - 1)];
  const dayIndex = plan.days.indexOf(day);
  const currency = plan.details.currency_code;
  const total = estimate(day.activities);
  const costLabel =
    total.unknown && !total.known
      ? 'Prices to confirm'
      : `${money(total.known, currency)}${total.unknown ? ' + prices to confirm' : ' estimated'}`;
  const dayWeather = weather?.days.find((w) => w.date === day.day_date);
  const stay = plan.planning?.preferences.stay;
  const lastPlace = [...day.activities].reverse().find((a) => coordinates(a.place))?.place;
  const back = stay && lastPlace && coordinates(lastPlace) ? stayLeg(lastPlace, stay) : null;
  const walkBack = back?.minutes ?? 0;
  const firstPlace = day.activities.find((a) => coordinates(a.place))?.place;
  const outByTransit = Boolean(
    stay && firstPlace && coordinates(firstPlace) && stayLeg(stay, firstPlace).transit,
  );
  const walking =
    day.activities.reduce(
      (sum, activity, n) => sum + (n > 0 || stay ? (activity.travel_minutes_before ?? 0) : 0),
      0,
    ) + walkBack;
  return (
    <section className="itinerary-preview" id="trip-preview" aria-labelledby="preview-title">
      <div className="preview-heading">
        <h2 id="preview-title" ref={title} tabIndex={-1}>
          {shared ? 'Itinerary' : 'Your itinerary'}
        </h2>
        {shared ? null : (
          <a className="button secondary small" href="#trip-chat">
            Ask for a change ↓
          </a>
        )}
      </div>
      <div className="day-pills preview-day-tabs" role="group" aria-label="Preview a day">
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
                {day.activities.length} {day.activities.length === 1 ? 'stop' : 'stops'}
                {walking ? ` · ${durationLabel(walking)} travel` : ''} · {costLabel}
              </p>
              {weather && dayWeather ? (
                <p className="day-weather">
                  {weatherLine(weather, dayWeather)}{' '}
                  <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                    Open-Meteo
                  </a>
                </p>
              ) : null}
            </div>
            <button
              className="button secondary small map-toggle"
              type="button"
              aria-expanded={mapOpen}
              aria-controls="preview-map"
              onClick={() => setMapOpen((v) => !v)}
            >
              {mapOpen ? 'Hide map' : 'Show map'}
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
                  const fit =
                    plan.planning?.method === 'ai'
                      ? activity.notes.match(/AI suggestion: ([^\n]+)/)?.[1]
                      : undefined;
                  const source = sourcePlace(activity);
                  return (
                    <tr
                      key={activity.activity_id}
                      id={`preview-stop-${activity.activity_id}`}
                      tabIndex={-1}
                      className={selected === activity.activity_id ? 'selected' : ''}
                      onMouseEnter={() =>
                        mapOpen &&
                        Date.now() > hoverPausedUntil.current &&
                        setSelected(activity.activity_id)
                      }
                    >
                      <th scope="row">
                        <time>{activity.start_time}</time>
                        <span>to {activity.end_time}</span>
                      </th>
                      <td>
                        {activity.travel_minutes_before != null &&
                        activity.travel_minutes_before > 0 &&
                        (n > 0 || stay) ? (
                          <p className="preview-transfer">
                            {stay && !day.activities.slice(0, n).some((a) => a.place)
                              ? `${activity.travel_minutes_before} min ${outByTransit ? 'by bus, train or taxi' : 'walk'} from ${stayName(stay)} · estimate`
                              : `${activity.travel_minutes_before} min walk`}
                            {stay && !day.activities.slice(0, n).some((a) => a.place)
                              ? ''
                              : plan.planning?.routes === 'checked'
                                ? ' · route checked'
                                : ' · estimate'}
                          </p>
                        ) : null}
                        <div className="preview-stop-name">
                          <span className="location-number">{n + 1}</span>
                          <strong>{activity.title}</strong>
                        </div>
                        <p className="stop-meta">
                          {activity.place?.name ?? 'Free time nearby'} ·{' '}
                          {durationLabel(minutes(activity.end_time) - minutes(activity.start_time))}
                        </p>
                        {fit ? <p className="preview-fit">{fit}</p> : null}
                        {source || url ? (
                          <p className="stop-links">
                            {url ? (
                              <a href={url} target="_blank" rel="noopener noreferrer">
                                Google Maps ↗
                              </a>
                            ) : null}
                            {source ? (
                              <a
                                className="venue-source"
                                href={source.source}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Venue info ↗
                              </a>
                            ) : null}
                          </p>
                        ) : null}
                        {canRate && activity.place ? (
                          <StopRating
                            title={activity.title}
                            value={ratings.ratings[activity.activity_id]?.rating}
                            onRate={(r) => void ratings.rate(activity.activity_id, r)}
                          />
                        ) : null}
                      </td>
                      <td
                        className={`preview-price${cost.unknown && !cost.known ? ' unknown' : ''}`}
                        data-label="Estimate"
                      >
                        {cost.unknown && !cost.known
                          ? 'To confirm'
                          : `${money(cost.known, currency)}${cost.unknown ? ' +' : ''}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="empty-day">
              <h3>This day is open</h3>
              <p>Ask below to add a place to this day.</p>
            </div>
          )}
          {ratings.error ? (
            <p className="form-error" role="alert">
              {ratings.error}
            </p>
          ) : null}
          {day.activities.length && walkBack ? (
            <p className="preview-transfer stay-return">
              {walkBack} min {back?.transit ? 'by bus, train or taxi' : 'walk'} back to{' '}
              {stayName(stay!)} · estimate
            </p>
          ) : null}
        </div>
        <aside className="preview-map" id="preview-map" hidden={!mapOpen}>
          {mapOpen ? (
            <DayMap
              key={day.day_date}
              city={plan.details.destination.city_name}
              activities={day.activities}
              stay={stay}
              selected={selected}
              onSelect={(id) => {
                setSelected(id);
                hoverPausedUntil.current = Date.now() + 1000;
                requestAnimationFrame(() => {
                  const stop = document.getElementById(`preview-stop-${id}`);
                  stop?.focus({ preventScroll: true });
                  stop?.scrollIntoView({ block: 'center' });
                });
              }}
            />
          ) : null}
        </aside>
      </div>
      {shared ? null : (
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
      )}
    </section>
  );
}
