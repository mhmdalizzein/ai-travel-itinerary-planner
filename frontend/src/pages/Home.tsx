import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { Arrow } from '../components/Arrow';
import { romeDetails } from '../demo/rome';
import rawDays from '../demo/rome.json';
import { cents, estimate, money, type Plan, type PlanDay } from '../planner/model';
import { dateLabel } from '../trips';

const days = rawDays as PlanDay[];
const details = romeDetails();
const tripEstimate = estimate(days.flatMap((day) => day.activities)).known;
const budget = cents(details.budget_amount);

function ExampleCard() {
  const [index, setIndex] = useState(0);
  const day = days[index];
  return (
    <section className="example-card" aria-label="Rome sample itinerary">
      <div className="example-days" role="group" aria-label="Days of the sample itinerary">
        {days.map((item, number) => (
          <button
            key={item.day_date}
            type="button"
            aria-pressed={index === number}
            aria-controls="example-schedule"
            onClick={() => setIndex(number)}
          >
            Day {number + 1}
            <span>{dateLabel(item.day_date)}</span>
          </button>
        ))}
      </div>
      <div id="example-schedule" className="example-schedule" aria-live="polite" aria-atomic="true">
        <div className="example-day-heading">
          <h3>{day.day_title}</h3>
          <span>{money(estimate(day.activities).known)}</span>
        </div>
        <ol>
          {day.activities.map((activity) => (
            <li key={activity.activity_id}>
              <time>{activity.start_time}</time>
              <span>{activity.title}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="example-budget">
        <div>
          <span>Trip estimate</span>
          <strong data-testid="home-trip-estimate">{money(tripEstimate)}</strong>
        </div>
        <progress
          value={tripEstimate}
          max={budget}
          aria-label="Sample trip estimate against its budget"
        />
        <p>of a {money(budget)} budget</p>
      </div>
    </section>
  );
}

const ideas = ['Lisbon', 'Kyoto', 'Marrakech', 'New York', 'Istanbul'];

const questions: [string, string][] = [
  [
    'Where can I plan a trip?',
    'Any city or town in the world. Type it the way you’d say it; if the name matches several places, you choose the right one.',
  ],
  [
    'Do I need an account?',
    'No. You can plan and change a trip without one. Sign in when you want to save trips, share a link or come back on another device.',
  ],
  [
    'How do I change my plan?',
    'Under your schedule, write what you want, for example “On day 2 start after 10 and skip the museum”. You see the change before it’s applied, and you can undo it.',
  ],
  [
    'Are times, prices and opening hours guaranteed?',
    'No. Walking times and costs are estimates, and places change their hours. Check with each place before you go.',
  ],
  [
    'How does the weather work?',
    'Trips in the next two weeks show the forecast. Later trips show what the weather was on the same dates last year, clearly labelled.',
  ],
  [
    'Can I book flights and hotels here?',
    'Each trip has Flights and Hotels tabs that open Google Flights, Kayak, Skyscanner, Booking.com, Google Hotels and Airbnb with your dates filled in, plus the best area to stay for your plan. Booking and payment happen on the site you choose.',
  ],
  [
    'Who can see my trips?',
    'Only you. A trip is visible to others only if you create a share link, and you can turn that link off at any time. Shared trips hide your notes and where you stay.',
  ],
];

function daysUntil(date: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${date}T00:00:00`).getTime() - today.getTime()) / 86400000);
}

function countdown(date: string) {
  const days = daysUntil(date);
  if (days <= 0) return 'Happening now';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

/** The saved trip that is happening now or starts soonest. */
function upcomingTrip(trips: Plan[]) {
  return trips
    .filter((trip) => daysUntil(trip.details.end_date) >= 0)
    .sort((a, b) => a.details.start_date.localeCompare(b.details.start_date))[0];
}

export function Home() {
  const { user } = useAuth();
  const { plan, saved } = usePlanner();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [place, setPlace] = useState('');
  const [from, setFrom] = useState('');
  useEffect(() => {
    if (hash === '#trip-search') navigate('/plan', { replace: true });
    if (hash === '#questions')
      requestAnimationFrame(() => document.getElementById('questions')?.scrollIntoView());
  }, [hash, navigate]);
  function startPlanning(event: FormEvent) {
    event.preventDefault();
    const typed = place.trim();
    const origin = from.trim();
    const params = new URLSearchParams();
    if (typed) params.set('place', typed);
    if (typed && origin) params.set('from', origin);
    navigate(params.size ? `/plan?${params}` : '/plan');
  }
  const next = upcomingTrip(saved);

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <img
          className="hero-photograph"
          srcSet={`${import.meta.env.BASE_URL}images/destinations/rome.webp 960w, ${import.meta.env.BASE_URL}images/destinations/rome-hero.webp 1600w`}
          sizes="(max-width: 1264px) 100vw, 1200px"
          src={`${import.meta.env.BASE_URL}images/destinations/rome-hero.webp`}
          alt="The Colosseum in Rome, Italy"
          width="1600"
          height="1088"
          fetchPriority="high"
        />
        <div className="hero-shade" />
        <div className="hero-content">
          <h1 id="hero-title">Your trip, planned day by day.</h1>
          <p>
            Tell us where you’re going and what you love. Get a realistic schedule with real places,
            a map and walking routes.
          </p>
          <form className="hero-search" role="search" onSubmit={startPlanning}>
            <label htmlFor="home-from" className="visually-hidden">
              Where are you travelling from?
            </label>
            <input
              id="home-from"
              className="hero-from"
              value={from}
              maxLength={150}
              autoComplete="address-level2"
              placeholder="From"
              onChange={(e) => setFrom(e.target.value)}
            />
            <label htmlFor="home-place" className="visually-hidden">
              Where are you going?
            </label>
            <input
              id="home-place"
              value={place}
              maxLength={150}
              autoComplete="off"
              placeholder="Where are you going?"
              onChange={(e) => setPlace(e.target.value)}
            />
            <button className="button hero-plan-link" type="submit">
              Plan this trip <Arrow />
            </button>
          </form>
          <div className="hero-ideas" aria-label="Ideas">
            <span>Try</span>
            {ideas.map((idea) => (
              <Link key={idea} className="chip" to={`/plan?place=${encodeURIComponent(idea)}`}>
                {idea}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {plan || next || user ? (
        <section className="home-continue" aria-label="Your trips">
          {plan ? (
            <div className="continue-item">
              <span className="continue-label">Open now</span>
              <strong>{plan.title}</strong>
              <p>
                {plan.details.destination.city_name} · {dateLabel(plan.details.start_date)}
              </p>
              <Link className="button secondary small" to="/itinerary">
                Continue <Arrow />
              </Link>
            </div>
          ) : null}
          {next && next.id !== plan?.id ? (
            <div className="continue-item">
              <span className="continue-label">{countdown(next.details.start_date)}</span>
              <strong>{next.title}</strong>
              <p>
                {next.details.destination.city_name} · {dateLabel(next.details.start_date)}
              </p>
              <Link className="button secondary small" to="/my-trips">
                Your trips ({saved.length}) <Arrow />
              </Link>
            </div>
          ) : null}
          {!plan && !next && user ? (
            <div className="continue-item">
              <span className="continue-label">Welcome back</span>
              <strong>
                {saved.length
                  ? `${saved.length} saved ${saved.length === 1 ? 'trip' : 'trips'}`
                  : 'No trips yet'}
              </strong>
              <p>
                {saved.length
                  ? 'Pick up where you left off.'
                  : 'Your first plan takes a few minutes.'}
              </p>
              <Link className="button secondary small" to={saved.length ? '/my-trips' : '/plan'}>
                {saved.length ? 'Open My trips' : 'Start planning'} <Arrow />
              </Link>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="home-section" aria-labelledby="features-title">
        <div className="section-head">
          <div>
            <h2 id="features-title">More than a list of places</h2>
            <p>Every plan comes with what you need once you’re there.</p>
          </div>
        </div>
        <ul className="feature-grid">
          <li className="feature">
            <div className="feature-visual" aria-hidden="true">
              <svg viewBox="0 0 220 110">
                <path
                  d="M28 82 C 60 30, 95 95, 120 55 S 175 20, 196 38"
                  fill="none"
                  stroke="var(--brand)"
                  strokeWidth="3"
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                />
                {[
                  [28, 82, '1'],
                  [120, 55, '2'],
                  [196, 38, '3'],
                ].map(([x, y, n]) => (
                  <g key={n}>
                    <circle cx={x} cy={y} r="13" fill="var(--brand)" />
                    <text
                      x={x}
                      y={Number(y) + 5}
                      textAnchor="middle"
                      fontSize="14"
                      fontWeight="700"
                      fill="#fff"
                    >
                      {n}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
            <h3>Every stop on a map</h3>
            <p>See the day’s route, then open walking directions in Google Maps.</p>
          </li>
          <li className="feature">
            <div className="feature-visual" aria-hidden="true">
              <span className="mini-bubble user">Start day 2 at 10:30</span>
              <span className="mini-bubble reply">
                Here’s the updated day.
                <b>Apply change</b>
              </span>
            </div>
            <h3>Change it by asking</h3>
            <p>Write what you want different. You see a preview before anything changes.</p>
          </li>
          <li className="feature">
            <div className="feature-visual mini-weather" aria-hidden="true">
              <span>
                <b>Day 1</b> Sunny · 24° / 15°
              </span>
              <span>
                <b>Day 2</b> Showers · 19° / 13°
              </span>
            </div>
            <h3>Weather for every day</h3>
            <p>
              A forecast when your trip is close, and last year’s weather when it’s further away.
            </p>
          </li>
          <li className="feature">
            <div className="feature-visual mini-actions" aria-hidden="true">
              <span>Add to calendar</span>
              <span>Print or PDF</span>
              <span>Copy share link</span>
            </div>
            <h3>Take it with you</h3>
            <p>
              Add every stop to your calendar, print it, or send a view-only link to whoever’s
              coming.
            </p>
          </li>
        </ul>
      </section>

      <section className="home-section home-example" aria-labelledby="example-title">
        <div className="example-introduction">
          <span className="section-kicker">See it first</span>
          <h2 id="example-title">Three days in Rome</h2>
          <p>
            A finished itinerary you can open, explore on the map and change by asking. No account
            needed.
          </p>
          <dl className="example-trip-facts">
            <div>
              <dt>Days</dt>
              <dd>{days.length}</dd>
            </div>
            <div>
              <dt>Stops</dt>
              <dd>{days.flatMap((day) => day.activities).length}</dd>
            </div>
            <div>
              <dt>Estimate</dt>
              <dd>{money(tripEstimate)}</dd>
            </div>
          </dl>
          <Link className="button" to="/example">
            Explore the Rome example <Arrow />
          </Link>
        </div>
        <ExampleCard />
      </section>

      <section
        className="home-section"
        id="questions"
        tabIndex={-1}
        aria-labelledby="questions-title"
      >
        <div className="section-head">
          <h2 id="questions-title">Questions</h2>
        </div>
        <div className="faq">
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
