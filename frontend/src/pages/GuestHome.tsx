import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { Arrow } from '../components/Arrow';
import { romeDetails } from '../demo/rome';
import rawDays from '../demo/rome.json';
import { cents, estimate, money, type PlanDay } from '../planner/model';
import { dateLabel } from '../trips';

const days = rawDays as PlanDay[];
const details = romeDetails();
const tripEstimate = estimate(days.flatMap((day) => day.activities)).known;
const budget = cents(details.budget_amount);

function ExampleCard() {
  const [index, setIndex] = useState(0);
  const day = days[index];
  return (
    <section className="home-example" aria-label="Rome sample itinerary">
      <div className="example-heading">
        <p className="eyebrow">SAMPLE ITINERARY</p>
        <span>
          {days.length} days · {details.traveler_count} traveler
        </span>
      </div>
      <div className="example-destination">
        <div>
          <p>
            {new Intl.DisplayNames(['en'], { type: 'region' }).of(details.destination.country_code)}
          </p>
          <h2>A few days in {details.destination.city_name}.</h2>
        </div>
        <svg width="66" height="52" viewBox="0 0 66 52" fill="none" aria-hidden="true">
          <path
            d="M5 46h56M10 46V23l46-9v32M10 23l46 3M10 33l46 3M10 14l46-9v9"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M17 46v-5a3 3 0 0 1 6 0v5m6 0v-4a3 3 0 0 1 6 0v4m6 0v-3a3 3 0 0 1 6 0v3M17 30v-3m12 5v-4m12 6v-4m6 5v-4M17 20v-4m12 2v-4m12 2v-4m6 3v-4"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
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
          <span>{money(estimate(day.activities).known)} est.</span>
        </div>
        <ol>
          {day.activities.map((activity) => (
            <li key={activity.activity_id}>
              <time>{activity.start_time}</time>
              <span>{activity.title}</span>
              <span className="example-stop-dot" aria-hidden="true" />
            </li>
          ))}
        </ol>
      </div>
      <div className="example-budget">
        <div>
          <span>Trip estimate</span>
          <strong data-testid="home-trip-estimate">{money(tripEstimate)}</strong>
        </div>
        <p>of {money(budget)} budget</p>
        <progress
          value={tripEstimate}
          max={budget}
          aria-label="Sample trip estimate against its budget"
        />
      </div>
      <p className="example-caption">
        Illustrative stops and costs. Open the example to explore and edit it.
      </p>
    </section>
  );
}

export function GuestHome() {
  const { user } = useAuth();
  const { plan, saved } = usePlanner();
  return (
    <>
      <section className="hero guest-hero">
        <div className="hero-copy">
          <p className="eyebrow">A PLACE FOR YOUR TRAVEL PLANS</p>
          <h1>
            Your next trip,
            <br />
            one day at a time.
          </h1>
          <p className="intro">
            Bring your places, plans, and budget together.
            <br className="desktop-break" /> Leave a little room for the unexpected.
          </p>
          <p className="hero-detail">
            Start with a city and your dates, or explore a sample trip to see how the days fit
            together.
          </p>
          <div className="hero-actions">
            <Link className="button" to="/start?goal=details">
              Start planning <Arrow />
            </Link>
            <Link className="text-link" to="/start?goal=example">
              Explore the Rome example <span aria-hidden="true">↗</span>
            </Link>
          </div>
          <p className="quiet-note">Continue as a guest. No account needed.</p>
          {user ? (
            <Link
              className="home-return text-link"
              to={plan ? '/itinerary' : saved.length ? '/my-trips' : '/workspace'}
            >
              {plan
                ? 'Return to your open itinerary'
                : saved.length
                  ? `Your saved trips (${saved.length})`
                  : 'Return to your workspace'}{' '}
              <span aria-hidden="true">→</span>
            </Link>
          ) : null}
        </div>
        <ExampleCard />
      </section>
      <section
        className="home-approach"
        id="how-it-works"
        tabIndex={-1}
        aria-labelledby="approach-title"
      >
        <div className="home-approach-heading">
          <p className="eyebrow">FROM AN IDEA TO A FEW GOOD DAYS</p>
          <h2 id="approach-title">Give your trip a shape.</h2>
          <p>A plan you can read, adjust, and come back to.</p>
        </div>
        <ol>
          <li>
            <span className="step-number">01</span>
            <h3>Start with your essentials</h3>
            <p>
              Choose a city, dates, interests, and a budget. Keep your trip details in one place.
            </p>
          </li>
          <li>
            <span className="step-number">02</span>
            <h3>See how each day fits</h3>
            <p>
              Explore the Rome sample, follow its daily schedule, and see where the estimated costs
              go.
            </p>
          </li>
          <li>
            <span className="step-number">03</span>
            <h3>Make it your own</h3>
            <p>
              Move a stop, take a break, or change an activity. Save a copy in this browser for
              later.
            </p>
          </li>
        </ol>
      </section>
    </>
  );
}
