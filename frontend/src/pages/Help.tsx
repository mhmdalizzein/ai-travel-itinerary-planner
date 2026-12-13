import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';

export function Help() {
  const { user } = useAuth();
  const { plan } = usePlanner();
  const [search, setSearch] = useState('');
  const topics = [
    {
      id: 'planning',
      title: 'Start a trip',
      keywords: 'destination dates budget interests form build preview',
      steps: [
        'Open Plan a trip. Choose a destination, start and end dates, and your total activity budget.',
        'Choose your interests, daily pace, earliest start and walking preference. Add anything you want to skip.',
        'Choose Build itinerary. The next screen shows your dates and a card for every day. You can plan without signing in.',
      ],
      note: 'The current catalog suggests up to three days per city. Extra days stay open. Current opening hours and admission prices need checking.',
      to: '/plan',
      action: 'Go to the planning form',
    },
    {
      id: 'reading',
      title: 'Understand your itinerary',
      keywords: 'result days schedule overview activities stops',
      steps: [
        'Check the destination and dates at the top. Choose View day 1, or select any day card.',
        'Follow the numbered schedule. Each stop shows its start/end time, place, travel estimate and known costs.',
        'Use Schedule and Map & directions to jump between the timeline and its matching numbered pins.',
      ],
      note: 'A free-time block is time to rest or choose your own meal; it is not a restaurant reservation.',
      to: plan ? '/itinerary' : '/example',
      action: plan ? 'Open your itinerary' : 'Try the Rome example',
    },
    {
      id: 'changing',
      title: 'Change a stop or add your own',
      keywords: 'edit delete move replace activity time location',
      steps: [
        'Open a day and choose Edit this day.',
        'Edit an activity, move it, remove it, or choose Add an activity. Enter a place and coordinates if you want a map pin.',
        'Choose Apply changes. Review the schedule and route again, then save the updated trip to your account.',
      ],
      note: 'Applying an edit updates the open trip. It does not automatically update the saved copy.',
      to: plan ? '/itinerary/day/1' : '/example',
      action: plan ? 'Choose a day to edit' : 'Practice with the example',
    },
    {
      id: 'maps',
      title: 'Find places and follow a walking route',
      keywords: 'google maps directions route walking pin location',
      steps: [
        'Open a day. Choose Map & directions to see the pins; the numbers match the schedule.',
        'Choose Open walking route in Google Maps. A new tab or the Maps app opens with the pinned stops in order. Longer days are split into numbered route parts.',
        'Use View place in Google Maps on a stop, or Walk here from stop… for one leg. Check the displayed route and local conditions before walking.',
      ],
      note: 'Unpinned stops are excluded from directions. The embedded OpenStreetMap preview shows stop order, not road directions. You can hide it to reduce data use. Google Maps opens only when you choose its link.',
      to: plan ? '/itinerary/day/1#day-locations' : '/example',
      action: plan ? 'Open your day map' : 'Explore an example first',
    },
    {
      id: 'costs',
      title: 'Read the budget correctly',
      keywords: 'price free unknown estimates money currency total cost',
      steps: [
        'Open Budget estimate from your itinerary. Compare the known estimate with the budget you entered.',
        'Review missing prices separately. Unknown means a price has not been entered; it does not mean free.',
        'Update activity, food and local travel estimates as you confirm them. Save your changes when ready.',
      ],
      note: 'Flights and accommodation are excluded. Currency changes do not convert amounts. Example prices are illustrative.',
      to: plan ? '/budget' : '/plan',
      action: plan ? 'Review your budget' : 'Set a trip budget',
    },
    {
      id: 'saving',
      title: 'Save a trip and come back to it',
      keywords: 'sign in login account history saved trips reopen draft refresh',
      steps: [
        'Sign in from your itinerary; your open work carries through account entry. Create an account from the sign-in page if needed.',
        'Choose Save trip, or Save draft if days are still empty. Wait for Saved to account.',
        'Open My trips and choose Open trip. After editing, save again to update that account copy.',
      ],
      note: 'Visitor work is temporary and disappears on refresh or when you leave. Saved trips are private to your account. Signing out clears the working copy in this tab.',
      to: user ? '/my-trips' : plan ? '/login?next=itinerary' : '/login',
      action: user ? 'Open My trips' : 'Sign in to save trips',
    },
  ];
  const query = search.trim().toLowerCase();
  const matches = topics.filter((topic) =>
    `${topic.title} ${topic.keywords} ${topic.steps.join(' ')} ${topic.note}`
      .toLowerCase()
      .includes(query),
  );
  return (
    <article className="planner-page help-page">
      <div className="help-heading">
        <span className="section-kicker">A guide to your trip</span>
        <h1>What would you like to do?</h1>
        <p>Follow a short guide, then go straight to the screen you need.</p>
      </div>
      <div className="help-search field">
        <label htmlFor="help-search">Search help</label>
        <input
          id="help-search"
          type="search"
          placeholder="Try maps, save, edit or budget"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {!query ? (
        <nav className="help-index" aria-label="Help topics">
          {topics.map((topic, index) => (
            <a key={topic.id} href={`#${topic.id}`}>
              {
                [
                  'Start planning',
                  'Read your itinerary',
                  'Edit a day',
                  'Maps & directions',
                  'Budget & costs',
                  'Save & reopen',
                ][index]
              }{' '}
              ↓
            </a>
          ))}
        </nav>
      ) : null}
      <p className="help-count" role="status">
        {matches.length} {matches.length === 1 ? 'guide' : 'guides'}
        {query ? ` matching “${search.trim()}”` : ' to help you get started'}
      </p>
      <div className="help-guides">
        {matches.map((topic, index) => (
          <section
            id={topic.id}
            key={topic.id}
            className="help-guide"
            aria-labelledby={`${topic.id}-title`}
          >
            <div className="help-guide-heading">
              <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <h2 id={`${topic.id}-title`}>{topic.title}</h2>
            </div>
            <ol>
              {topic.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="help-note">{topic.note}</p>
            <Link className="button secondary" to={topic.to}>
              {topic.action} →
            </Link>
          </section>
        ))}
      </div>
      {!matches.length ? (
        <div className="help-empty">
          <h2>No matching guide</h2>
          <p>Try a shorter word such as maps, save, budget or edit.</p>
          <button className="button secondary" onClick={() => setSearch('')}>
            Show all guides
          </button>
        </div>
      ) : null}
      <aside className="help-troubleshooting">
        <h2>Something didn’t work?</h2>
        <p>
          If building or checking a route fails, your entered details and last usable plan stay in
          place. Check your connection, then try again. If the map cannot load, the schedule and
          Google Maps links are still available.
        </p>
        <Link className="text-link" to={plan ? '/itinerary' : '/plan'}>
          {plan ? 'Return to your itinerary' : 'Return to planning'} →
        </Link>
      </aside>
    </article>
  );
}
