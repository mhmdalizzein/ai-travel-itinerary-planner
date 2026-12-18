import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyPlan } from '../planner/EmptyPlan';
import { countdown, today, type StopState } from '../planner/live';
import type { Stay } from '../planner/curated';
import { clock, coordinates, type Activity } from '../planner/model';
import { NearMe } from '../planner/NearMe';
import { PlanLayout } from '../planner/PlanLayout';
import { usePlanner } from '../planner/context';
import { useTripWeather, weatherLine } from '../planner/weather';
import { cityOfDay } from '../planner/cities';
import { dateLabel } from '../trips';

const MEAL = /^(?:free time, then )?(?:breakfast|lunch|dinner) at /i;

/** Where a stop is: its place, the hotel for the way back, or a meal's name in the city. */
function target(activity: Activity, city: string, stay?: Stay) {
  const place = activity.place;
  if (coordinates(place)) return `${place!.latitude},${place!.longitude}`;
  if (/^back to /i.test(activity.title) && stay) return `${stay.latitude},${stay.longitude}`;
  if (MEAL.test(activity.title)) return `${activity.title.replace(MEAL, '')}, ${city}`;
  return place?.name ? `${place.name}, ${city}` : null;
}

/** Walking directions from wherever the traveller is now (Google uses their location). */
function directions(destination: string) {
  return `https://www.google.com/maps/dir/?${new URLSearchParams({
    api: '1',
    travelmode: 'walking',
    destination,
  })}`;
}

const labels: Record<StopState, string> = {
  done: 'Done',
  now: 'Now',
  next: 'Next',
  later: '',
};

/** Live Trip Mode: what is on now, what is next and when to leave. */
export function TodayPage() {
  const { plan } = usePlanner();
  const [at, setAt] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setAt(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const state = plan ? today(plan, at) : null;
  const date = state?.phase === 'during' ? state.date : '';
  // On a trip through several cities, today's city and hotel are the ones of this day.
  const here =
    plan && state?.phase === 'during' ? cityOfDay(plan, Math.max(0, state.dayNumber - 1)) : null;
  const weather = useTripWeather(
    (here?.destination ?? plan?.details.destination)?.destination_id ?? 0,
    date,
    date,
  );
  if (!plan || !state) return <EmptyPlan />;
  const city = (here?.destination ?? plan.details.destination).city_name;
  const way =
    state.phase === 'during' && state.next
      ? target(state.next, city, here ? here.stay : plan.planning?.preferences.stay)
      : null;
  const forecast = weather?.kind === 'forecast' ? weather.days.find((d) => d.date === date) : null;
  // A quick change opens the chat on today's day, with the request written in.
  const chat = (text: string) => ({
    to: {
      pathname: '/itinerary',
      search: state.phase === 'during' ? `?day=${state.dayNumber}` : '',
      hash: '#trip-chat',
    },
    state: { chatDraft: text },
  });

  return (
    <PlanLayout section="today">
      <section className="today-page" aria-labelledby="today-heading">
        {state.phase !== 'during' ? (
          <div className="today-off">
            {state.phase === 'before' ? (
              <p className="today-countdown" aria-hidden="true">
                <strong>{state.daysToGo}</strong>
                {state.daysToGo === 1 ? 'day to go' : 'days to go'}
              </p>
            ) : null}
            <h2 id="today-heading">Today</h2>
            <p>
              {state.phase === 'before'
                ? `Your trip starts ${state.daysToGo === 1 ? 'tomorrow' : `in ${state.daysToGo} days`}. On each day of the trip, this page shows what’s on now, what’s next and when to leave.`
                : 'This trip has ended. Your itinerary is still here to look back on.'}
            </p>
            <Link className="button secondary" to="/itinerary">
              See the itinerary
            </Link>
          </div>
        ) : (
          <>
            <header className="today-head">
              <h2 id="today-heading">
                Today · day {state.dayNumber} of {plan.days.length}
              </h2>
              <p>
                {dateLabel(state.date)} in {city} · {clock(state.minute)} local time
                {forecast ? ` · ${weatherLine(weather!, forecast)}` : ''}
              </p>
            </header>
            {state.dayNumber < 1 ? (
              <p>Nothing is planned for today.</p>
            ) : (
              <div className="today-grid">
                <div className="today-main">
                  <div className="today-focus">
                    {state.now ? (
                      <article className="today-now" aria-labelledby="today-now-title">
                        <span className="today-kicker">Now · until {state.now.end_time}</span>
                        <h3 id="today-now-title">{state.now.title}</h3>
                      </article>
                    ) : null}
                    {state.next ? (
                      <article className="today-next" aria-labelledby="today-next-title">
                        <span className="today-kicker">
                          Next · {state.next.start_time}–{state.next.end_time}
                        </span>
                        <h3 id="today-next-title">{state.next.title}</h3>
                        {state.leaveBy !== null ? (
                          <p className="today-leave" role="status">
                            {state.leaveBy > state.minute
                              ? `Leave ${countdown(state.minute, state.leaveBy)} (by ${clock(state.leaveBy)})`
                              : 'Time to go'}
                            {state.next.travel_minutes_before
                              ? ` · about ${state.next.travel_minutes_before} min on the way (estimate)`
                              : ''}
                          </p>
                        ) : null}
                        {way ? (
                          <a
                            className="button"
                            href={directions(way)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Directions from here ↗
                          </a>
                        ) : null}
                      </article>
                    ) : (
                      <article className="today-next">
                        <h3>Nothing else planned today</h3>
                        <p>Enjoy the evening, or ask for a change to add something.</p>
                      </article>
                    )}
                  </div>
                  <ol className="today-stops" aria-label="Today’s plan">
                    {state.stops.map(({ activity, state: s }) => (
                      <li key={activity.activity_id} data-state={s}>
                        <span className="today-time">{activity.start_time}</span>
                        <span className="today-title">{activity.title}</span>
                        {labels[s] ? <span className="today-tag">{labels[s]}</span> : null}
                      </li>
                    ))}
                  </ol>
                </div>
                <aside className="today-side">
                  <h3 className="today-side-title">Change today</h3>
                  <div className="today-actions" role="group" aria-label="Change today">
                    <Link
                      className="chip"
                      {...chat(`I’m tired: make day ${state.dayNumber} easier`)}
                    >
                      I’m tired
                    </Link>
                    <Link
                      className="chip"
                      {...chat(
                        `It’s raining on day ${state.dayNumber}: swap outdoor stops for indoor ones nearby`,
                      )}
                    >
                      It’s raining
                    </Link>
                    <Link
                      className="chip"
                      {...chat(`Make day ${state.dayNumber} cheaper with free places`)}
                    >
                      Make today cheaper
                    </Link>
                    <Link className="chip" {...chat('')}>
                      Something else…
                    </Link>
                  </div>
                  <p className="today-note">
                    Times and walks are estimates. Check opening hours before you go.
                  </p>
                  <NearMe date={state.date} minute={state.minute} />
                </aside>
              </div>
            )}
          </>
        )}
      </section>
    </PlanLayout>
  );
}
