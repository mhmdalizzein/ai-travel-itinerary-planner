import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { Arrow } from '../components/Arrow';
import { romeDetails } from '../demo/rome';
import rawDays from '../demo/rome.json';
import { cents, estimate, money, type PlanDay } from '../planner/model';
import { dateLabel } from '../trips';
import catalog from '../demo/catalog.json';
import { destinationMedia, destinationPhoto } from '../data/destinations';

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

const cityRegions: Record<string, string> = {
  IT: 'Europe',
  FR: 'Europe',
  GB: 'Europe',
  TR: 'Europe',
  JP: 'Asia',
  LB: 'Middle East',
  US: 'North America',
};
const cityOrder = [6, 5, 3, 7, 1, 2, 4];

export function Home() {
  const { user } = useAuth();
  const { plan, saved } = usePlanner();
  const navigate = useNavigate();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#trip-search') navigate('/plan', { replace: true });
  }, [hash, navigate]);
  const [region, setRegion] = useState('All');
  const matchingCities = cityOrder
    .map((id) => catalog.destinations.find((city) => city.destination_id === id)!)
    .filter((city) => region === 'All' || cityRegions[city.country_code] === region);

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

      <section className="home-section" aria-labelledby="cities-title">
        <div className="section-head">
          <div>
            <h2 id="cities-title">Where to next?</h2>
            <p>Pick a city to start, or type any destination in the planner.</p>
          </div>
          <div className="city-regions" role="group" aria-label="Filter destinations by region">
            {['All', 'Europe', 'Asia', 'Middle East', 'North America'].map((item) => (
              <button
                type="button"
                key={item}
                aria-pressed={region === item}
                onClick={() => setRegion(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <div className="city-choice-grid">
          {matchingCities.map((city) => (
            <Link
              className="city-choice"
              key={city.destination_id}
              to={`/plan?destination=${city.destination_id}`}
              aria-label={`Plan a trip to ${city.city_name}, ${destinationMedia[city.destination_id].country}`}
            >
              <span className="city-photo-frame">
                <img
                  className="destination-photograph"
                  src={destinationPhoto(city.destination_id)}
                  srcSet={`${import.meta.env.BASE_URL}images/destinations/${destinationMedia[city.destination_id].slug}-small.webp 480w, ${destinationPhoto(city.destination_id)} 960w`}
                  sizes="(max-width: 600px) 90vw, (max-width: 1000px) 45vw, 280px"
                  alt=""
                  width="960"
                  height="653"
                  loading="lazy"
                />
              </span>
              <span className="city-card-copy">
                <strong>{city.city_name}</strong>
                <small>{destinationMedia[city.destination_id].country}</small>
                <span className="city-description">
                  {destinationMedia[city.destination_id].caption}
                </span>
              </span>
            </Link>
          ))}
        </div>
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
            <h3>Fine-tune and keep it</h3>
            <p>Ask for changes in plain language, then save, print or add it to your calendar.</p>
          </li>
        </ol>
      </section>
    </>
  );
}
