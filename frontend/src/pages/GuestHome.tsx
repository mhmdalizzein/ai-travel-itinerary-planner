import { useState } from 'react';
import { isDemo } from '../config';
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
        <p className="example-label">Rome example</p>
        <span>
          {days.length} days · {details.traveler_count} traveler
        </span>
      </div>
      <div className="example-destination">
        <div>
          <p>
            {new Intl.DisplayNames(['en'], { type: 'region' }).of(details.destination.country_code)}
          </p>
          <h2>{details.destination.city_name}</h2>
        </div>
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
      <p className="example-caption">Illustrative costs. Every stop can be edited.</p>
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
          <h1>Plan your next trip.</h1>
          <p className="intro">Keep your places, daily schedule and budget together.</p>
          <p className="hero-detail">
            Choose a city and dates to start, or explore the Rome example to see the planner in use.
          </p>
          <div className="hero-actions">
            <Link
              className="button"
              to={
                isDemo
                  ? user
                    ? '/start?goal=new'
                    : '/login?next=details'
                  : user
                    ? '/trips/new'
                    : '/login'
              }
            >
              Start planning <Arrow />
            </Link>
            {isDemo ? (
              <Link className="text-link" to={user ? '/start?goal=example' : '/login?next=example'}>
                Explore the Rome example <span aria-hidden="true">↗</span>
              </Link>
            ) : null}
          </div>
          <p className="quiet-note">
            {isDemo
              ? 'Sign in, create an account, or choose guest mode to continue.'
              : 'Sign in to keep your trip details together.'}
          </p>
          {user ? (
            <Link
              className="home-return text-link"
              to={
                isDemo && plan ? '/itinerary' : isDemo && saved.length ? '/my-trips' : '/workspace'
              }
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
          <h2 id="approach-title">How it works</h2>
          <p>From the trip outline to a day-by-day itinerary.</p>
        </div>
        <ol>
          <li>
            <span className="step-number">01</span>
            <h3>Choose your trip</h3>
            <p>
              Choose a city, dates, interests, and a budget. Keep your trip details in one place.
            </p>
          </li>
          <li>
            <span className="step-number">02</span>
            <h3>Plan the days</h3>
            <p>Add places and times to each day, then check the schedule and map.</p>
          </li>
          <li>
            <span className="step-number">03</span>
            <h3>Save and return</h3>
            <p>Save a copy in this browser, or download a backup to keep elsewhere.</p>
          </li>
        </ol>
      </section>
    </>
  );
}
