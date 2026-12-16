import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { homeTrips, TodayCard, YourTrips } from '../home/YourTrips';

const questions: [string, string][] = [
  [
    'Where can I plan a trip?',
    'Any city or town in the world. Type it the way you’d say it; if the name matches several places, you choose the right one.',
  ],
  [
    'Do I need an account?',
    'No. You can plan and change a trip without one. Sign in when you want to save trips, share a link or come back on another device.',
  ],
  [
    'How do I change my plan?',
    'Under your schedule, write what you want, for example “On day 2 start after 10 and skip the museum”. You see the change before it’s applied, and you can undo it.',
  ],
  [
    'Are times, prices and opening hours guaranteed?',
    'No. Walking times and costs are estimates, and places change their hours. Check with each place before you go.',
  ],
  [
    'How does the weather work?',
    'Trips in the next two weeks show the forecast. Later trips show what the weather was on the same dates last year, clearly labelled.',
  ],
  [
    'Can I book flights and hotels here?',
    'Each trip has Flights and Hotels tabs that open Google Flights, Kayak, Skyscanner, Booking.com, Google Hotels and Airbnb with your dates filled in, plus the best area to stay for your plan. Booking and payment happen on the site you choose.',
  ],
  [
    'Who can see my trips?',
    'Only you. A trip is visible to others only if you create a share link, and you can turn that link off at any time. Shared trips hide your notes and where you stay.',
  ],
];

/** What the planner really does, in plain words. Every item is a working feature. */
const features: { icon: string; title: string; text: string }[] = [
  {
    icon: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
    title: 'Real places, day by day',
    text: 'Named sights, restaurants and cafés from OpenStreetMap and Wikipedia, grouped by area so you are not crossing the city all day.',
  },
  {
    icon: 'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2V6Zm5-2v14m6-12v14',
    title: 'A map with walking routes',
    text: 'Every day on a map, with the walk between stops, distances and a directions link. Walking times are estimates.',
  },
  {
    icon: 'M4 5h16v11H8l-4 4V5Zm4 5h8M8 13h5',
    title: 'Change it by writing',
    text: '“Make day 2 easier”, “it’s raining on day 3”, “skip the museum”. You see the change before it is applied, and you can undo it.',
  },
  {
    icon: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5V11Zm7 4v2',
    title: 'Lock what matters',
    text: 'Lock a stop, or its time too, and every later change keeps it.',
  },
  {
    icon: 'M3 12h4l3-8 4 16 3-8h4',
    title: 'Whole days, not just sights',
    text: 'Breakfast near your hotel, lunch and dinner nearby, time to rest, and your arrival and departure fitted around flight or train times.',
  },
  {
    icon: 'M6 7h12l-1 13H7L6 7Zm3 0V5a3 3 0 0 1 6 0v2',
    title: 'Ready to go',
    text: 'Weather for your dates, a packing list, ways to get there, flight and hotel search links, a calendar file and a share link.',
  },
];

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const steps: [string, string][] = [
  ['Tell us the trip', 'Where you start, where you are going and your dates.'],
  ['Answer a few questions', 'Budget, what you love, the pace you like and anything to skip.'],
  [
    'Get your plan, then shape it',
    'Check every day on the map and ask for changes in your own words.',
  ],
];

export function Home() {
  const { plan, saved } = usePlanner();
  const navigate = useNavigate();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#trip-search') navigate('/plan', { replace: true });
    if (hash === '#questions')
      requestAnimationFrame(() => document.getElementById('questions')?.scrollIntoView());
  }, [hash, navigate]);
  const rows = homeTrips(plan, saved);
  const now = rows.find((r) => r.status === 'ongoing');

  return (
    <div className="home-app">
      <section className="home-hero" aria-labelledby="home-title">
        <h1 id="home-title">Your whole trip, planned in one place</h1>
        <p>
          Real places, a realistic day-by-day schedule and a map with walking routes. Change
          anything by simply writing what you want.
        </p>
        <Link className="button home-start" to="/plan">
          Start planning
        </Link>
        <figure className="home-preview">
          <img
            src={`${import.meta.env.BASE_URL}images/home/itinerary-preview.jpg`}
            alt="A planned day in Rome: four stops with times, walking routes and costs, shown next to a map"
            width="1770"
            height="1080"
            fetchPriority="high"
          />
        </figure>
      </section>

      {now || rows.length ? (
        <div className="home-body">
          {now ? <TodayCard trip={now.trip} open={now.open} /> : null}
          <YourTrips rows={rows} />
        </div>
      ) : null}

      <section className="home-block home-features" aria-labelledby="features-title">
        <div className="home-center-head">
          <h2 id="features-title">Everything your trip needs</h2>
          <p>Built around what you like, where you are going and how you like to travel.</p>
        </div>
        <ul className="feature-list">
          {features.map((f) => (
            <li key={f.title}>
              <span className="feature-icon">
                <Icon path={f.icon} />
              </span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="home-block home-steps-block" aria-labelledby="steps-title">
        <div className="home-center-head">
          <h2 id="steps-title">How it works</h2>
        </div>
        <ol className="step-list">
          {steps.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        className="home-block"
        id="questions"
        tabIndex={-1}
        aria-labelledby="questions-title"
      >
        <div className="home-center-head">
          <h2 id="questions-title">Questions</h2>
        </div>
        <div className="faq">
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="home-cta" aria-labelledby="cta-title">
        <h2 id="cta-title">Ready for your next trip?</h2>
        <Link className="button home-start" to="/plan">
          Start planning
        </Link>
      </section>
    </div>
  );
}
