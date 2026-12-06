import { Link } from 'react-router-dom';
import { isDemo } from '../config';
export function Help() {
  return (
    <article className="help-page planner-page">
      <div className="trip-heading">
        <h1>Help</h1>
        <p>Planning a trip and keeping your work.</p>
      </div>
      <nav className="help-index" aria-label="Help topics">
        {['planning', 'saving', 'estimates', 'maps', 'accounts'].map((id) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={(event) => {
              event.preventDefault();
              const target = document.getElementById(id);
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: 'start' });
            }}
          >
            {id === 'estimates'
              ? 'Costs and estimates'
              : id === 'accounts'
                ? 'Account access'
                : id[0].toUpperCase() + id.slice(1)}
          </a>
        ))}
      </nav>
      <section id="planning" tabIndex={-1}>
        <h2>Plan a trip</h2>
        <p>
          Choose one city, your dates, a budget and at least one interest. Trips can cover 1–30 days
          for one traveler. The first and last dates both count.
        </p>
        <p>
          Create an empty itinerary and add your own stops, or explore the Rome example. The
          example’s prices, times and locations are illustrative.
        </p>
        <Link className="text-link" to={isDemo ? '/start?goal=new' : '/trips/new'}>
          Plan a trip →
        </Link>
      </section>
      <section id="saving" tabIndex={-1}>
        <h2>Save and return</h2>
        <p>
          {isDemo
            ? 'Your working details are kept in this tab, including when you refresh. Save the itinerary to keep a browser copy after the tab closes or you leave guest mode. You can also save unfinished itineraries as drafts.'
            : 'The trip outline stays available while you move around the site. Save features are part of the itinerary connection.'}
        </p>
        <p>
          Saved browser copies are stored on this device. Clearing browser data removes them. Use a
          backup to move them elsewhere or keep an extra copy.
        </p>
        {isDemo ? (
          <Link className="text-link" to="/account">
            Browser storage and backups →
          </Link>
        ) : null}
      </section>
      <section id="estimates" tabIndex={-1}>
        <h2>Costs and estimates</h2>
        <p>
          The trip budget covers activities, food and local travel. Flights and accommodation are
          separate. Changing the currency in trip details keeps the entered number; it does not
          convert prices.
        </p>
        <p>
          A blank price is unknown. Enter 0 when something is free. Totals add the known prices and
          show missing estimates separately. A rounded daily spending guide is an allowance, not an
          estimate of actual costs.
        </p>
        <p>
          Times cannot overlap. Reordering preserves activity durations and needs known travel times
          between stops. Check availability, opening hours and current prices before travelling.
        </p>
      </section>
      <section id="maps" tabIndex={-1}>
        <h2>Map locations</h2>
        <p>
          Choose Show map in a daily plan to load the map. Numbered pins match the schedule.
          Connecting lines show the order of stops, not walking or driving directions.
        </p>
        <p>
          You can add a place name without a pin. If you know the coordinates, add both latitude and
          longitude in the activity editor.
        </p>
        <p>
          Maps use{' '}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenStreetMap data
          </a>{' '}
          and{' '}
          <a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">
            Leaflet
          </a>
          . An internet connection is needed to load map tiles. Your schedule stays available if the
          map cannot load.
        </p>
        <p>
          <a
            href={`${import.meta.env.BASE_URL}licenses/leaflet.txt`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Leaflet licence
          </a>
        </p>
      </section>
      <section id="accounts" tabIndex={-1}>
        <h2>Account access</h2>
        <p>
          {isDemo
            ? 'Guest access includes the current planning, editing, budget and browser-save features. Online accounts, automatic recommendations and cloud saves need the later backend connection. Guest mode does not create an account or collect a password.'
            : 'Use your email and password to sign in. If you do not have an account, use Create an account on the sign-in page.'}
        </p>
        <Link className="text-link" to="/login">
          {isDemo ? 'Guest access' : 'Sign in'} →
        </Link>
      </section>
    </article>
  );
}
