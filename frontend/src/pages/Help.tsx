import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
export function Help() {
  const { user } = useAuth();
  return (
    <article className="planner-page help-page">
      <div className="trip-heading">
        <h1>Help</h1>
        <p>Everything you need to plan and manage a trip.</p>
      </div>
      <nav className="help-index" aria-label="Help topics">
        <a href="#planning">Plan a trip</a>
        <a href="#saving">Save and reopen</a>
        <a href="#costs">Budgets</a>
        <a href="#maps">Maps</a>
        <a href="#account-help">Your account</a>
      </nav>
      <section id="planning">
        <h2>Plan a trip</h2>
        <p>
          Choose your destination, dates, budget and interests on Home. Answer the remaining
          travel-style questions on the same form and choose Build itinerary. Trips cover 1–30 days;
          outline review is optional.
        </p>
        <p>
          The catalog preview groups source-linked places by neighborhood, limits main activities to
          two or three and includes a break. Current catalog coverage provides up to three suggested
          days per city; extra dates stay open for your own plans. You can also start with empty
          days or explore the Rome example. Check opening hours and admission before visiting.
        </p>
        <Link className="text-link" to="/plan">
          Start a trip
        </Link>
      </section>
      <section id="saving">
        <h2>Save and reopen</h2>
        <p>
          Save trip keeps your itinerary in your signed-in account. An unfinished itinerary can be
          saved as a draft. My trips shows only your own saved trips; you can search, sort, reopen,
          or delete them.
        </p>
        <p>
          Applying an activity or budget edit changes the open itinerary. Use Save trip to update
          its saved version. Unsaved changes stay in the current tab until you sign out. Download
          itinerary exports the current plan as text.
        </p>
        <Link className="text-link" to={user ? '/my-trips' : '/login'}>
          {user ? 'Go to My trips' : 'Sign in to save trips'}
        </Link>
      </section>
      <section id="costs">
        <h2>Budgets and estimates</h2>
        <p>
          The budget view adds activity, food, and local travel estimates. Missing prices are
          separate from free activities. Flights and accommodation are excluded, and changing
          currency does not convert prices.
        </p>
        <p>
          Example prices are illustrative. Check actual prices and availability before travelling.
        </p>
      </section>
      <section id="maps">
        <h2>Maps and travel times</h2>
        <p>
          Choose Show map in a daily plan to view stops that have coordinates. The line shows their
          order. Suggested plans also offer Check walking routes, which requests walking-time
          estimates from OSRM using OpenStreetMap data. It contacts an external service and may be
          unavailable. Check local conditions before travelling. The schedule remains usable without
          the map.
        </p>
      </section>
      <section id="account-help">
        <h2>Your account</h2>
        <p>
          Explore destinations and use the planner without an account. Sign in to save trips and see
          your history. Trip history is stored on the server and belongs to your account. Signing
          out clears the open working itinerary from this tab and leaves saved trips in your
          account.
        </p>
        <Link className="text-link" to={user ? '/account' : '/login'}>
          {user ? 'Account details' : 'Sign in'}
        </Link>
      </section>
    </article>
  );
}
