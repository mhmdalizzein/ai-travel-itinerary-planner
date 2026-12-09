import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { Arrow } from '../components/Arrow';
import { romeDetails } from '../demo/rome';
import rawDays from '../demo/rome.json';
import { cents, estimate, money, type PlanDay } from '../planner/model';
import { dateLabel, dayCount, parseDate, cityLabel } from '../trips';
import catalog from '../demo/catalog.json';
import { TravelIcon } from '../components/Icon';
import type { TripSearch } from '../trip-search';
import { destinationMedia, destinationPhoto } from '../data/destinations';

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
  const { user, ready } = useAuth();
  const { plan, saved } = usePlanner();
  const navigate = useNavigate();
  const [search, setSearch] = useState<TripSearch>({
    destination_id: '',
    start_date: '',
    end_date: '',
  });
  const [region, setRegion] = useState('All cities');
  const [searchError, setSearchError] = useState('');
  const cityField = useRef<HTMLSelectElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const matchingCities = cityOrder
    .map((id) => catalog.destinations.find((city) => city.destination_id === id)!)
    .filter((city) => region === 'All cities' || cityRegions[city.country_code] === region);

  function change(patch: Partial<TripSearch>) {
    setSearch((value) => ({ ...value, ...patch }));
    setSearchError('');
  }
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let error = '';
    if (!catalog.destinations.some((city) => String(city.destination_id) === search.destination_id))
      error = 'Choose a destination city.';
    else if (parseDate(search.start_date) === null || parseDate(search.end_date) === null)
      error = 'Choose a valid start date and end date.';
    else {
      const count = dayCount(search.start_date, search.end_date);
      if (count === null) error = 'The end date must be on or after the start date.';
      else if (count > catalog.rules.max_days) error = 'Choose a trip of 30 days or fewer.';
    }
    if (error) {
      setSearchError(error);
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    navigate('/trips/new', { state: { tripSearch: search } });
  }
  function chooseCity(id: number) {
    change({ destination_id: String(id) });
    cityField.current?.focus({ preventScroll: true });
    document.getElementById('trip-search')?.scrollIntoView({
      block: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  return (
    <>
      <section className="travel-search-hero photo-hero" aria-labelledby="search-title">
        <img
          className="hero-photograph"
          srcSet={`${import.meta.env.BASE_URL}images/destinations/rome.webp 960w, ${import.meta.env.BASE_URL}images/destinations/rome-hero.webp 1600w`}
          sizes="100vw"
          src={`${import.meta.env.BASE_URL}images/destinations/rome-hero.webp`}
          alt="The Colosseum and the streets of Rome, Italy"
          width="1600"
          height="1088"
          fetchPriority="high"
        />
        <div className="hero-shade" />
        <div className="search-intro">
          <span className="hero-eyebrow">A LITTLE PLANNING. A LOT TO LOOK FORWARD TO.</span>
          <h1 id="search-title">Plan your next trip.</h1>
          <p>Real places, thoughtful days, and time to slow down. Where are you heading?</p>
        </div>
        <form id="trip-search" className="trip-search-box" noValidate onSubmit={submitSearch}>
          <div className="search-box-heading">
            <span>
              <TravelIcon name="map" /> Build an itinerary
            </span>
            <span>One city · Up to 30 days</span>
          </div>
          <div className="search-fields">
            <label className="search-cell search-destination" htmlFor="home-city">
              <span>Where to?</span>
              <select
                id="home-city"
                ref={cityField}
                aria-label="Search destination"
                value={search.destination_id}
                onChange={(event) => change({ destination_id: event.target.value })}
              >
                <option value="">Choose a destination</option>
                {catalog.destinations.map((city) => (
                  <option key={city.destination_id} value={city.destination_id}>
                    {cityLabel(city)}
                  </option>
                ))}
              </select>
            </label>
            <label className="search-cell" htmlFor="home-start">
              <span>Start date</span>
              <input
                id="home-start"
                aria-label="Search start date"
                type="date"
                min="1000-01-01"
                max="9999-12-31"
                value={search.start_date}
                onChange={(event) => change({ start_date: event.target.value })}
              />
            </label>
            <label className="search-cell" htmlFor="home-end">
              <span>End date</span>
              <input
                id="home-end"
                aria-label="Search end date"
                type="date"
                min={parseDate(search.start_date) !== null ? search.start_date : '1000-01-01'}
                max="9999-12-31"
                value={search.end_date}
                onChange={(event) => change({ end_date: event.target.value })}
              />
            </label>
            <div className="search-cell search-traveler">
              <span>Travelers</span>
              <strong>
                <TravelIcon name="person" /> 1 traveler
              </strong>
            </div>
            <button className="button search-submit" disabled={!ready} type="submit">
              <TravelIcon name="search" /> Plan my trip
            </button>
          </div>
          {searchError ? (
            <p ref={feedback} role="alert" tabIndex={-1} className="search-error">
              {searchError}
            </p>
          ) : null}
          <div className="search-box-bottom">
            <p>Next: your budget, interests, and five questions about how you travel.</p>
            <Link to="/plan" className="text-link">
              Start planning <Arrow />
            </Link>
          </div>
        </form>
        <div className="search-assurances">
          <a
            className="home-how-link"
            href="#how-it-works"
            onClick={(event) => {
              event.preventDefault();
              const section = document.getElementById('how-it-works');
              section?.focus({ preventScroll: true });
              section?.scrollIntoView({
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 'instant'
                  : 'smooth',
              });
            }}
          >
            How it works
          </a>
          <span>
            <TravelIcon name="calendar" /> Day-by-day schedules
          </span>
          <span>
            <TravelIcon name="saved" /> Private account history
          </span>
          <span>
            <TravelIcon name="map" /> Optional map of your stops
          </span>
        </div>
      </section>
      {user ? (
        <div className="home-continue">
          <div>
            <strong>Your plans are right here.</strong>
            <p>Pick up where you left off.</p>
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
      <section className="city-discovery" aria-labelledby="cities-title">
        <div className="travel-section-heading">
          <div>
            <h2 id="cities-title">Where would you like to go?</h2>
            <p>Choose a city to start planning.</p>
          </div>
          <span>{catalog.destinations.length} destinations</span>
        </div>
        <div className="city-regions" role="group" aria-label="Filter destinations by region">
          {['All cities', 'Europe', 'Asia', 'Middle East', 'North America'].map((item) => (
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
        <div className="city-choice-grid">
          {matchingCities.map((city) => (
            <button
              className="city-choice"
              type="button"
              key={city.destination_id}
              aria-pressed={search.destination_id === String(city.destination_id)}
              onClick={() => chooseCity(city.destination_id)}
            >
              <img
                className="destination-photograph"
                src={destinationPhoto(city.destination_id)}
                srcSet={`${import.meta.env.BASE_URL}images/destinations/${destinationMedia[city.destination_id].slug}-small.webp 480w, ${destinationPhoto(city.destination_id)} 960w`}
                sizes="(max-width: 600px) 90vw, (max-width: 1000px) 45vw, 280px"
                alt={`${city.city_name}, ${destinationMedia[city.destination_id].country}`}
                width="960"
                height="653"
                loading="lazy"
              />
              <span className="city-card-copy">
                <small>{destinationMedia[city.destination_id].country}</small>
                <strong>{city.city_name}</strong>
                <span className="city-description">
                  {destinationMedia[city.destination_id].caption}
                </span>
              </span>
              <span className="city-choice-arrow" aria-hidden="true">
                →
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="home-trip-example" aria-labelledby="example-title">
        <div className="example-introduction">
          <span className="example-section-label">TAKE A LOOK BEFORE YOU PLAN</span>
          <h2 id="example-title">See how a trip comes together.</h2>
          <p>
            Explore three days in Rome with a complete schedule and itemized costs. Open the
            example, change a stop, and see the budget update.
          </p>
          <dl className="example-trip-facts">
            <div>
              <dt>Duration</dt>
              <dd>3 days</dd>
            </div>
            <div>
              <dt>Stops</dt>
              <dd>{days.flatMap((day) => day.activities).length}</dd>
            </div>
            <div>
              <dt>Trip estimate</dt>
              <dd>{money(tripEstimate)}</dd>
            </div>
          </dl>
          <Link className="button" to="/example">
            Explore the Rome example <Arrow />
          </Link>
          <p className="example-boundary">Example prices and locations are illustrative.</p>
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
          <p>From your first search to a daily plan.</p>
        </div>
        <ol>
          <li>
            <span className="step-number">01</span>
            <h3>Choose your trip</h3>
            <p>
              Pick a destination and dates. Five short questions help shape a plan around your
              interests, pace, and things you want to skip.
            </p>
          </li>
          <li>
            <span className="step-number">02</span>
            <h3>Arrange your days</h3>
            <p>
              Keep each day in one area, with two or three main stops and a proper break. Open the
              source links and check the walking route.
            </p>
          </li>
          <li>
            <span className="step-number">03</span>
            <h3>Save and return</h3>
            <p>
              Change any stop, check opening times, and save the itinerary to your account. Explore
              first; sign in when you want to keep it.
            </p>
          </li>
        </ol>
      </section>
    </>
  );
}
