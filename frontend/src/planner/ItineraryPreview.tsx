import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWikiThumb, venueWebsite, wikiSource } from '../media/wiki';
import { Glyph } from '../components/Icon';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { usePlanner } from './context';
import { DayMap } from './DayMap';
import { TripChat } from './TripChat';
import { coordinates, durationLabel, estimate, money, minutes, type Plan } from './model';
import { distanceKm, sourcePlace } from './curated';
import { listedHours, openDuring } from './hours';
import { googlePlaceUrl } from './google-maps';
import { stayName, stayLeg } from './stay';
import { cityOfDay, cityPlan, tripCities } from './cities';
import { usePlanWeather, weatherLine } from './weather';
import { dateLabel } from '../trips';
import { useAuth } from '../auth';
import { StopRating, useStopRatings } from './ratings';

/** The day-by-day itinerary. With `shared`, it shows someone else's trip read-only. */
/** Stops, lunches, breakfasts and dinners can be locked; the journey and hotel steps can't. */
function lockable(id: string) {
  return !id.startsWith('frame-') || /^frame-(?:breakfast|dinner)-/.test(id);
}

/** Keep an activity through every change: as a place, or as a place at this exact time. */
function LockControl({
  activity,
  mode,
  onChange,
}: {
  activity: Plan['days'][number]['activities'][number];
  mode: 'place' | 'time' | undefined;
  onChange: (mode: 'place' | 'time' | undefined) => void;
}) {
  if (!mode)
    return (
      <p className="lock-control">
        <button
          type="button"
          className="text-button"
          aria-label={`Lock ${activity.title}`}
          title="Keep this in every change"
          onClick={() => onChange('place')}
        >
          Lock
        </button>
      </p>
    );
  return (
    <p className="lock-control" data-locked={mode}>
      <span>
        <Glyph name="lock" />{' '}
        {mode === 'time' ? `Locked at ${activity.start_time}` : 'Locked · time can change'}
      </span>
      <button
        type="button"
        className="text-button"
        onClick={() => onChange(mode === 'time' ? 'place' : 'time')}
      >
        {mode === 'time' ? 'Let the time change' : 'Keep the time too'}
      </button>
      <button
        type="button"
        className="text-button"
        aria-label={`Unlock ${activity.title}`}
        onClick={() => onChange(undefined)}
      >
        Unlock
      </button>
    </p>
  );
}

/** Breakfast, dinner and journey entries carry an icon instead of a stop number. */
function frameIcon(id: string, title: string) {
  const kind = id.split('-')[1];
  if (/^Travel (from|home)/.test(title)) return <Glyph name="train" />;
  if (kind === 'breakfast' || kind === 'dinner') return <Glyph name="meal" />;
  if (kind === 'return' || kind === 'checkin' || kind === 'bags') return <Glyph name="bed" />;
  if (kind === 'leave') return <Glyph name="train" />;
  if (kind === 'free') return <Glyph name="cup" />;
  if (kind === 'evening') return <Glyph name="moon" />;
  if (kind === 'intercity') return <Glyph name={/^Fly/.test(title) ? 'plane' : 'train'} />;
  if (kind === 'arrive' || kind === 'airport') return <Glyph name="plane" />;
  return <Glyph name="car" />;
}

/** Every entry carries its kind: getting around, the stay, food, or a sight. */
function CategoryTag({ id, title }: { id: string; title: string }) {
  const kind = id.startsWith('frame-') ? id.split('-')[1] : id.startsWith('break-') ? 'lunch' : '';
  const food =
    ['breakfast', 'dinner', 'lunch'].includes(kind) ||
    /\b(lunch|breakfast|brunch|dinner|gelato|coffee|café|cafe|food|snack|tasting)\b/i.test(title);
  const stay = ['return', 'checkin', 'bags'].includes(kind);
  const transit =
    ['intercity', 'arrive', 'airport', 'leave', 'travel'].includes(kind) ||
    /^Travel (from|home)/.test(title);
  const category: [string, string] | null = food
    ? ['food', 'Food & dining']
    : stay
      ? ['stay', 'Stay']
      : transit
        ? ['transit', 'Flights & transit']
        : kind === 'free' || kind === 'evening'
          ? null
          : ['activity', 'Sightseeing'];
  if (!category) return null;
  return <span className={`category-tag ${category[0]}`}>{category[1]}</span>;
}

/** A small photo of a sight from its Wikipedia article, when it has one. */
function StopPhoto({ source }: { source?: string }) {
  const src = useWikiThumb(source);
  return src ? (
    <img
      className="stop-photo"
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  ) : null;
}

export function ItineraryPreview({ shared }: { shared?: Plan } = {}) {
  const { plan: own, setPlan } = usePlanner();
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
        // A newly built trip opens at the very top: title, tabs, then the days.
        title.current?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  // Day pills sit on the trip banner when the trip page gives them a place there.
  const [pillSlot, setPillSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setPillSlot(shared ? null : document.getElementById('banner-days')), [shared]);
  const weather = usePlanWeather(plan);
  const { user } = useAuth();
  // Ratings belong to a saved trip in the traveller's own account.
  const canRate = Boolean(!shared && user && own?.saved_at);
  const ratings = useStopRatings(own?.id ?? '', canRate);
  if (!plan) return null;
  const trip: Plan = plan;
  const allDays = index < 0;
  const dayIndex = allDays ? 0 : Math.min(index, plan.days.length - 1);
  const day = plan.days[dayIndex];
  const currency = plan.details.currency_code;
  // On a multi-city trip each day has its own city and hotel.
  const multi = tripCities(plan).length > 1;
  /** What one day adds up to: travel, cost, weather and the way back to the hotel. */
  function facts(n: number) {
    const day = plan!.days[n];
    const total = estimate(day.activities);
    const costLabel =
      total.unknown && !total.known
        ? 'Prices to confirm'
        : `${money(total.known, currency)}${total.unknown ? ' + prices to confirm' : ' estimated'}`;
    const dayWeather = weather?.days.find((w) => w.date === day.day_date);
    const here = cityOfDay(plan!, n);
    const stay = here.stay;
    const lastPlace = [...day.activities].reverse().find((a) => coordinates(a.place))?.place;
    // A planned "Back to the hotel" entry replaces the generic return line.
    const framedReturn = day.activities.some((a) => a.activity_id.startsWith('frame-return'));
    const back =
      stay && lastPlace && coordinates(lastPlace) && !framedReturn
        ? stayLeg(lastPlace, stay)
        : null;
    const walkBack = back?.minutes ?? 0;
    const firstPlace = day.activities.find((a) => coordinates(a.place))?.place;
    const outByTransit = Boolean(
      stay && firstPlace && coordinates(firstPlace) && stayLeg(stay, firstPlace).transit,
    );
    const walking =
      day.activities.reduce(
        (sum, activity, k) => sum + (k > 0 || stay ? (activity.travel_minutes_before ?? 0) : 0),
        0,
      ) + walkBack;
    return { day, costLabel, dayWeather, here, stay, back, walkBack, outByTransit, walking };
  }
  const here = facts(dayIndex).here;
  const shownDays = allDays ? plan.days.map((_, n) => n) : [dayIndex];
  // With every day shown, stops are numbered through the whole trip, on the list and the map.
  const numberFrom = (n: number) =>
    allDays
      ? plan.days
          .slice(0, n)
          .reduce(
            (sum, d) =>
              sum + d.activities.filter((a) => !a.activity_id.startsWith('frame-')).length,
            0,
          )
      : 0;
  const pills = (
    <div className="banner-day-pills">
      <button
        type="button"
        className="all-days"
        aria-pressed={allDays}
        onClick={() => {
          setIndex(-1);
          setSelected(null);
        }}
      >
        All days
      </button>
      <div className="day-pills preview-day-tabs" role="group" aria-label="Preview a day">
        {plan.days.map((d, n) => (
          <button
            type="button"
            key={d.day_date}
            aria-pressed={!allDays && dayIndex === n}
            onClick={() => {
              setIndex(n);
              setSelected(null);
            }}
          >
            <strong>Day {n + 1}</strong>
            <span>
              {dateLabel(d.day_date)}
              {multi ? ` · ${cityOfDay(plan, n).destination.city_name}` : ''}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
  function schedule(dn: number) {
    const plan = trip;
    const { day, costLabel, dayWeather, here, stay, walkBack, back, outByTransit, walking } =
      facts(dn);
    return (
      <>
        {allDays ? null : (
          <div className="preview-day-heading">
            <div>
              {multi ? <p className="day-city">{here.destination.city_name}</p> : null}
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
        )}
        {day.activities.length ? (
          <table className="preview-table">
            <caption className="visually-hidden">Day {dn + 1} schedule</caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Your plan</th>
                <th scope="col">Price</th>
              </tr>
            </thead>
            <tbody>
              {day.activities.map((activity, n) => {
                const cost = estimate([activity]);
                // Typical prices we estimated (not quotes): say so, and why, on hover.
                const basis = activity.costs.find(
                  (c) =>
                    c.estimated_amount !== null &&
                    /^(Estimate|Found on|Free entry|Official price|Entry |Free: )/.test(
                      c.estimate_source,
                    ),
                )?.estimate_source;
                // Sights: the official page the price was read from.
                const priceUrl = activity.notes.match(/Price source: (https?:\/\/\S+)/)?.[1];
                const basisLabel = !basis
                  ? ''
                  : basis.startsWith('Estimate')
                    ? 'estimate'
                    : basis.startsWith('Free: ')
                      ? 'no ticket'
                      : /^(Official price|Free entry, stated)/.test(basis)
                        ? 'official price'
                        : 'listed price';
                const url = googlePlaceUrl(activity.place, plan.details.destination.city_name);
                const fit =
                  plan.planning?.method === 'ai'
                    ? activity.notes.match(/AI suggestion: ([^\n]+)/)?.[1]
                    : undefined;
                const source = sourcePlace(activity);
                // Distance and directions for the leg into this stop (straight line × 1.3).
                const here = coordinates(activity.place) ? activity.place : null;
                const prior = [...day.activities.slice(0, n)]
                  .reverse()
                  .find((a) => coordinates(a.place))?.place;
                const from = prior && coordinates(prior) ? prior : (stay ?? null);
                const legKm = here && from ? distanceKm(from, here) * 1.3 : null;
                const directions =
                  here && from
                    ? `https://www.google.com/maps/dir/?api=1&origin=${from.latitude},${from.longitude}&destination=${here.latitude},${here.longitude}&travelmode=${legKm! > 2.5 ? 'transit' : 'walking'}`
                    : undefined;
                const venue = activity.place
                  ? undefined
                  : activity.title.match(/(?:breakfast|lunch|dinner) at (.+)$/i)?.[1];
                // The restaurant's own site, when OpenStreetMap lists one.
                const website = venue ? venueWebsite(activity.notes) : undefined;
                const venueMap = venue
                  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue}, ${plan.details.destination.city_name}`)}`
                  : undefined;
                // A restaurant or place found for a chat request: show what it is.
                const found =
                  activity.place && activity.notes.includes('Found on OpenStreetMap')
                    ? activity.notes.split('. Found on OpenStreetMap')[0]
                    : undefined;
                const listing =
                  venue || found
                    ? activity.notes.match(
                        /https:\/\/www\.openstreetmap\.org\/\S+?(?=[\s.,]*(?:\s|$))/,
                      )?.[0]
                    : undefined;
                // Listed hours, checked against this day and time (they move with edits).
                const hours = listedHours(activity.notes);
                const openThen = hours
                  ? openDuring(
                      hours,
                      day.day_date,
                      minutes(activity.start_time),
                      minutes(activity.end_time),
                    )
                  : null;
                const detail = found
                  ? found
                  : activity.place
                    ? activity.place.name
                    : venue || activity.activity_id.startsWith('frame-')
                      ? activity.notes.split(/\. (?:Listed on|Also nearby)|\n/)[0]
                      : 'Free time nearby';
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
                      <CategoryTag id={activity.activity_id} title={activity.title} />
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
                          {legKm
                            ? ` · ${legKm < 1 ? `${Math.round(legKm * 10) * 100} m` : `${legKm.toFixed(1)} km`}`
                            : ''}
                          {directions ? (
                            <>
                              {' · '}
                              <a href={directions} target="_blank" rel="noopener noreferrer">
                                Directions ↗
                              </a>
                            </>
                          ) : null}
                        </p>
                      ) : null}
                      <div className="preview-stop-name">
                        {activity.activity_id.startsWith('frame-') ? (
                          <span className="location-number frame" aria-hidden="true">
                            {frameIcon(activity.activity_id, activity.title)}
                          </span>
                        ) : (
                          // The number is the stop's pin: pressing it shows the stop on the map.
                          <button
                            type="button"
                            className="location-number"
                            aria-label={`Show ${activity.title} on the map`}
                            aria-pressed={selected === activity.activity_id}
                            onClick={() => {
                              setMapOpen(true);
                              setSelected(activity.activity_id);
                            }}
                          >
                            {numberFrom(dn) +
                              day.activities
                                .slice(0, n + 1)
                                .filter((a) => !a.activity_id.startsWith('frame-')).length}
                          </button>
                        )}
                        <strong>{activity.title}</strong>
                      </div>
                      <p className="stop-meta">
                        {detail} ·{' '}
                        {durationLabel(minutes(activity.end_time) - minutes(activity.start_time))}
                      </p>
                      {openThen === false ? (
                        <p className="hours-warning">
                          May be closed at this time: OpenStreetMap lists the hours as {hours}.
                          Check before you go.
                          {shared ? null : (
                            <>
                              {' '}
                              <Link
                                to={{ search: `?day=${dn + 1}`, hash: '#trip-chat' }}
                                state={{
                                  chatDraft: `On day ${dn + 1}, replace ${activity.title} with another sight nearby that is open on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${day.day_date}T00:00:00Z`))}s`,
                                }}
                              >
                                Swap it for another place ↓
                              </Link>
                            </>
                          )}
                        </p>
                      ) : openThen ? (
                        <p className="stop-hours">Open then, per OpenStreetMap ({hours})</p>
                      ) : null}
                      {fit ? <p className="preview-fit">{fit}</p> : null}
                      {venueMap ? (
                        <p className="stop-links">
                          <a href={venueMap} target="_blank" rel="noopener noreferrer">
                            Google Maps ↗
                          </a>
                          {listing ? (
                            <a
                              className="venue-source"
                              href={listing}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Venue info ↗
                            </a>
                          ) : null}
                          {website ? (
                            <a href={website} target="_blank" rel="noopener noreferrer">
                              Website ↗
                            </a>
                          ) : null}
                        </p>
                      ) : null}
                      {source || url ? (
                        <p className="stop-links">
                          {url ? (
                            <a href={url} target="_blank" rel="noopener noreferrer">
                              Google Maps ↗
                            </a>
                          ) : null}
                          {source || (found && listing) ? (
                            <a
                              className="venue-source"
                              href={source?.source ?? listing}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Venue info ↗
                            </a>
                          ) : null}
                        </p>
                      ) : null}
                      {!shared && plan.planning && lockable(activity.activity_id) ? (
                        <LockControl
                          activity={activity}
                          mode={plan.planning?.preferences.locks?.[activity.activity_id]}
                          onChange={(mode) => {
                            if (!plan.planning) return;
                            const locks = { ...(plan.planning.preferences.locks ?? {}) };
                            if (mode) locks[activity.activity_id] = mode;
                            else delete locks[activity.activity_id];
                            setPlan({
                              ...plan,
                              planning: {
                                ...plan.planning,
                                preferences: { ...plan.planning.preferences, locks },
                              },
                            });
                          }}
                        />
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
                      data-label="Price"
                    >
                      <StopPhoto source={wikiSource(activity.notes) ?? source?.source} />
                      {cost.unknown && !cost.known
                        ? 'To confirm'
                        : `${money(cost.known, currency)}${cost.unknown ? ' +' : ''}`}
                      {basis && priceUrl ? (
                        <a
                          className="price-basis"
                          title={basis}
                          href={priceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {basisLabel}
                        </a>
                      ) : basis ? (
                        <small className="price-basis" title={basis}>
                          {basisLabel}
                        </small>
                      ) : null}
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
        {day.activities.length && walkBack ? (
          <p className="preview-transfer stay-return">
            {walkBack} min {back?.transit ? 'by bus, train or taxi' : 'walk'} back to{' '}
            {stayName(stay!)} · estimate
          </p>
        ) : null}
      </>
    );
  }
  return (
    <section className="itinerary-preview" id="trip-preview" aria-labelledby="preview-title">
      <div className="preview-heading">
        <h2 id="preview-title" ref={title} tabIndex={-1}>
          {shared ? 'Itinerary' : 'Your itinerary'}
        </h2>
        {shared ? null : (
          // Stops are added by writing them: this opens the change box, not a form.
          <a className="button small add-stop" href="#trip-chat">
            + Add stop
          </a>
        )}
      </div>
      {multi ? (
        <ol className="route-strip" aria-label="Your route">
          {plan.planning?.preferences.origin ? (
            <li className="route-home">
              {plan.planning.preferences.origin.split(',')[0]} <Glyph name="plane" />
            </li>
          ) : null}
          {tripCities(plan).map((city, n, all) => {
            const first = cityPlan(plan, city.index).firstDay;
            const move = n < all.length - 1 ? cityPlan(plan, n + 1).firstDay : -1;
            const flies = plan.days[move]?.activities.some(
              (a) => a.activity_id.startsWith('frame-intercity-') && a.title.startsWith('Fly'),
            );
            return (
              <li key={city.index}>
                <button
                  type="button"
                  aria-pressed={here.index === city.index}
                  onClick={() => {
                    setIndex(first);
                    setSelected(null);
                  }}
                >
                  <strong>{city.destination.city_name}</strong>
                  <small>
                    {city.days} {city.days === 1 ? 'day' : 'days'}
                  </small>
                </button>
                {n < all.length - 1 ? (
                  <span>
                    {' '}
                    <Glyph name={flies ? 'plane' : 'train'} />
                    <span className="visually-hidden">
                      {flies ? 'then fly to' : 'then by train or coach to'}
                    </span>
                  </span>
                ) : plan.planning?.preferences.origin ? (
                  <span>
                    {' '}
                    <Glyph name="plane" />
                  </span>
                ) : null}
              </li>
            );
          })}
          {plan.planning?.preferences.origin ? (
            <li className="route-home">{plan.planning.preferences.origin.split(',')[0]}</li>
          ) : null}
        </ol>
      ) : null}
      {pillSlot ? createPortal(pills, pillSlot) : pills}
      <div className="preview-workspace" data-map={mapOpen} data-side={!shared}>
        <div className="preview-schedule">
          {allDays ? (
            <>
              <div className="preview-day-heading">
                <div>
                  <h3>Every day</h3>
                  <p>
                    {plan.days.length} days ·{' '}
                    {plan.days.reduce((sum, d) => sum + d.activities.length, 0)} stops
                  </p>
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
              {shownDays.map((dn) => (
                <details className="day-group" key={plan.days[dn].day_date} open>
                  <summary>
                    <strong>Day {dn + 1}</strong>
                    <span>
                      {dateLabel(plan.days[dn].day_date)} · {plan.days[dn].day_title}
                    </span>
                  </summary>
                  {schedule(dn)}
                </details>
              ))}
            </>
          ) : (
            schedule(dayIndex)
          )}
          {ratings.error ? (
            <p className="form-error" role="alert">
              {ratings.error}
            </p>
          ) : null}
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
        </div>
        {/* The map fills the right side and stays in view while the days scroll. */}
        <div className="preview-side">
          <aside className="preview-map" id="preview-map" hidden={!mapOpen}>
            {mapOpen ? (
              <DayMap
                key={allDays ? 'all' : day.day_date}
                city={plan.details.destination.city_name}
                activities={shownDays.flatMap((n) => plan.days[n].activities)}
                stay={here.stay}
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
      </div>
    </section>
  );
}
