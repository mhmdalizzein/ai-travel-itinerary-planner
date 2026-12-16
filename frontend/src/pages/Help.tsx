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
      title: 'Plan a new trip',
      keywords: 'destination dates budget interests form build start',
      steps: [
        'Open Plan a trip and type any city or town. If the name matches several places, pick the one you mean. Add your dates (up to 30 days).',
        'Answer four short questions in your own words: budget and interests, how your days should feel, and anything to skip.',
        'Review your answers and choose Build itinerary. Your schedule opens automatically — no account needed.',
      ],
      note: 'If a place name is ambiguous, add the region or country.',
      to: '/plan',
      action: 'Go to the planning form',
    },
    {
      id: 'reading',
      title: 'Read your itinerary',
      keywords: 'result days schedule overview activities stops time',
      steps: [
        'Pick a day above the schedule. Each stop shows its time, place, length and estimated cost.',
        'Numbers on each stop match the pins on the map.',
        'Free time is a break to rest or eat where you like — it isn’t a booking.',
      ],
      note: 'Opening hours and prices change. Check with the venue before you go.',
      to: plan ? '/itinerary' : '/example',
      action: plan ? 'Open your itinerary' : 'Try the Rome example',
    },
    {
      id: 'changing',
      title: 'Change your plan',
      keywords: 'edit delete move replace activity remove add chat ask',
      steps: [
        'Under your schedule, type what you want, for example “On day 2 remove the museum and start after 10”.',
        'Check the before-and-after preview, then choose Apply changes or Keep original.',
        'Changed your mind? Undo last chat edit puts the previous version back.',
      ],
      note: 'Changes are only saved to your account when you choose Save trip.',
      to: plan ? '/itinerary#trip-chat' : '/example',
      action: plan ? 'Ask for a change' : 'Practice with the example',
    },
    {
      id: 'maps',
      title: 'Maps and directions',
      keywords: 'google maps directions route walking pin location navigate',
      steps: [
        'Choose Show map to see the day’s stops. Select a stop to highlight it on the schedule.',
        'Choose Walking route in Google Maps to get turn-by-turn directions for the whole day.',
        'Use the Google Maps link on any stop to open just that place.',
      ],
      note: 'The line on the map shows the order of stops, not the exact street route.',
      to: plan ? '/itinerary#preview-map' : '/example',
      action: plan ? 'Open your day map' : 'Explore an example first',
    },
    {
      id: 'costs',
      title: 'Budget and costs',
      keywords: 'price free unknown estimates money currency total cost',
      steps: [
        'Open the Costs tab to compare known costs with your budget, by category and by day.',
        'A price marked “to confirm” is unknown — it isn’t counted as free.',
        'Ask in the chat to change your budget target at any time.',
      ],
      note: 'Flights and accommodation are kept separate from the activity budget.',
      to: plan ? '/budget' : '/plan',
      action: plan ? 'Review your budget' : 'Set a trip budget',
    },
    {
      id: 'saving',
      title: 'Save, share and come back',
      keywords: 'sign in login account history saved trips reopen calendar print share',
      steps: [
        'Sign in from your itinerary — your open trip comes with you. New here? Create an account from the sign-in page.',
        'Choose Save trip. Your trip appears in My trips, private to your account.',
        'Use Add to calendar, Print or PDF, or Share to take your plan with you.',
      ],
      note: 'Trips you haven’t saved disappear when you close the tab.',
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
        <h1>How can we help?</h1>
        <p>Short answers for every step of your trip.</p>
      </div>
      <div className="help-search field">
        <label htmlFor="help-search">Search help</label>
        <input
          id="help-search"
          type="search"
          placeholder="Try maps, save, change or budget"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {query ? (
        <p className="help-count" role="status">
          {matches.length} {matches.length === 1 ? 'result' : 'results'} for “{search.trim()}”
        </p>
      ) : null}
      <div className="help-guides">
        {matches.map((topic, index) => (
          <details
            id={topic.id}
            key={`${topic.id}-${query ? 'q' : 'all'}`}
            className="help-guide"
            open={!!query || index === 0}
          >
            <summary>
              <h2>{topic.title}</h2>
            </summary>
            <div className="help-guide-body">
              <ol>
                {topic.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="help-note">{topic.note}</p>
              <Link className="button secondary small" to={topic.to}>
                {topic.action} →
              </Link>
            </div>
          </details>
        ))}
      </div>
      {!matches.length ? (
        <div className="help-empty">
          <h2>No matching guide</h2>
          <p>Try a shorter word such as maps, save, budget or change.</p>
          <button className="button secondary" onClick={() => setSearch('')}>
            Show all guides
          </button>
        </div>
      ) : null}
      <aside className="help-contact">
        <h2>Something went wrong?</h2>
        <p>
          Your answers and your last working plan are always kept. Check your connection and try
          again — if the map won’t load, the schedule and directions still work.
        </p>
        <Link className="text-link" to={plan ? '/itinerary' : '/plan'}>
          {plan ? 'Back to your itinerary' : 'Back to planning'} →
        </Link>
      </aside>
    </article>
  );
}
