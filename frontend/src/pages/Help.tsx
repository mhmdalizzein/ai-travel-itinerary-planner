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
        'Open Plan a trip. Type a city and country, such as Granada, Spain, then add the dates. Next checks the location; if the name is ambiguous, add the region.',
        'Write your interests, daily style and things to skip in your own words. Enter an amount, currency code and earliest start. Back keeps your answers; Review lets you change a category.',
        'Choose Build itinerary. Your day-by-day schedule preview opens automatically. Select a day above the table to see its stops; no sign-in is required.',
      ],
      note: 'Worldwide discovery uses source-listed places near the resolved city. Coverage varies; extra days can stay open. The separate Rome example uses the bundled catalog. Opening hours and admission prices need checking.',
      to: '/plan',
      action: 'Go to the planning form',
    },
    {
      id: 'reading',
      title: 'Understand your itinerary',
      keywords: 'result days schedule overview activities stops',
      steps: [
        'After building, the first day opens in the preview automatically. Select another day above the schedule table; the map follows the selected day.',
        'Read the Time, Your plan and Estimate columns. Stop numbers match the map. On mobile, each table row becomes a readable stop card.',
        'Choose Show map to open that day’s route. Hide the map whenever you only need the schedule.',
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
        'Select a day in the preview, then choose Ask for a change. Type your request in the conversation.',
        'Review the Before and After table. Apply changes updates the preview; Keep original discards the proposal. Undo last chat edit restores the previous version if no later changes were made.',
        'Type one request, such as In day 1 remove Colosseum, Replace stop 1 with Roman Forum, Add Colosseum, or Less walking. Review affected travel and hours, then Save trip.',
      ],
      note: 'Text edits use available source-listed places, subject to pace, exclusions and proximity. Less walking removes a stop to reduce estimated distance. Free-form AI and live verification still need provider connections. Edits never save automatically.',
      to: plan ? '/itinerary#trip-chat' : '/example',
      action: plan ? 'Open the change conversation' : 'Practice with the example',
    },
    {
      id: 'maps',
      title: 'Find places and follow a walking route',
      keywords: 'google maps directions route walking pin location',
      steps: [
        'Open a day. Choose Show map to see the pins; the numbers match the schedule.',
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
        'Open Costs from your itinerary. Compare the known estimate with the budget you entered.',
        'Review missing prices separately. Unknown means a price has not been entered; it does not mean free.',
        'Use the change conversation to change your budget target. Changing the target does not change actual prices.',
      ],
      note: 'Flights have their own search tab and are excluded from this activity budget. Accommodation is excluded. Currency changes do not convert amounts. Example prices are illustrative.',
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
