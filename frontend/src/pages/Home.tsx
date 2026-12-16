import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { Arrow } from '../components/Arrow';
import { romeDetails } from '../demo/rome';
import rawDays from '../demo/rome.json';
import { cents, estimate, money, type PlanDay } from '../planner/model';
import { dateLabel } from '../trips';
import { destinationPhoto } from '../data/destinations';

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

export function Home() {
  const { user } = useAuth();
  const { plan, saved } = usePlanner();
  const navigate = useNavigate();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#trip-search') navigate('/plan', { replace: true });
  }, [hash, navigate]);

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
          <div className="action-row">
            <Link to="/plan" className="button hero-plan-link">
              Start planning <Arrow />
            </Link>
          </div>
        </div>
      </section>

      {user || plan ? (
        <div className="home-continue">
          <div>
            <strong>Welcome back.</strong>
            <p>{plan ? plan.title : 'Your saved trips are waiting.'}</p>
          </div>
          <Link className="button secondary" to={plan ? '/itinerary' : '/my-trips'}>
            {plan
              ? 'Return to your open itinerary'
              : saved.length
                ? `Your saved trips (${saved.length})`
                : 'Go to My trips'}{' '}
            <Arrow />
          </Link>
        </div>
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
            <div className="feature-visual mini-actions" aria-hidden="true">
              <span>Add to calendar</span>
              <span>Print or PDF</span>
              <span>Share</span>
            </div>
            <h3>Take it with you</h3>
            <p>Add every stop to your calendar, print it, or send it to whoever’s coming.</p>
          </li>
          <li className="feature">
            <div className="feature-visual" aria-hidden="true">
              <div className="mini-trip">
                <img src={destinationPhoto(5)} alt="" loading="lazy" />
                <span>
                  <strong>Weekend in Paris</strong>
                  <small>In 24 days</small>
                </span>
              </div>
              <div className="mini-trip">
                <img src={destinationPhoto(7)} alt="" loading="lazy" />
                <span>
                  <strong>Tokyo, first time</strong>
                  <small>Draft</small>
                </span>
              </div>
            </div>
            <h3>Keep every trip</h3>
            <p>Save trips to your account and pick up where you left off.</p>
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
        id="how-it-works"
        tabIndex={-1}
        aria-labelledby="approach-title"
      >
        <div className="section-head">
          <h2 id="approach-title">How it works</h2>
        </div>
        <ol className="home-steps">
          <li>
            <h3>Describe your trip</h3>
            <p>Destination, dates, budget and what you enjoy — in your own words.</p>
          </li>
          <li>
            <h3>Get a realistic plan</h3>
            <p>Two or three main stops a day, grouped by area, with breaks and walking times.</p>
          </li>
          <li>
            <h3>Fine-tune it</h3>
            <p>Ask for changes in plain language until the plan feels right.</p>
          </li>
        </ol>
      </section>
    </>
  );
}
