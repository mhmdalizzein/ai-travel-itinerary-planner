import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { homeTrips, TodayCard, YourTrips } from '../home/YourTrips';
import { guideCost, loadGuides, type GuideSummary } from '../guides/guides';
import { photoCredit } from '../home/city-photos';

const photo = (name: string) => `${import.meta.env.BASE_URL}images/destinations/${name}.webp`;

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
  ['Tell us the trip', 'Where you start, where you’re going and your dates.'],
  ['Answer five short questions', 'Budget, what you love, your pace and anything to skip.'],
  ['Shape it by writing', 'See every day on the map, then ask for changes in your own words.'],
];

/** Three photo frames; one frame at a time fades to its next destination. A still set for
 * reduced motion. */
// [file, description, focus point that keeps the subject in the cropped frame]. The tall
// frame takes portrait photos; the two small frames take landscape ones.
const frames: [string, string, string][][] = [
  [
    ['istanbul', 'Galata Bridge and the old city of Istanbul seen from Galata Tower', '45% 50%'],
    ['rome-hero', 'The Colosseum in Rome', '22% 50%'],
    ['eiffel', 'The Eiffel Tower in Paris against a blue sky', '50% 40%'],
  ],
  [
    ['beirut-small', 'Raouché rocks on the Beirut coast', '68% 50%'],
    ['new-york-small', 'Central Park in New York from above', '55% 50%'],
    ['hallstatt-small', 'Hallstatt and its lake under the Alps in autumn, Austria', '50% 50%'],
  ],
  [
    ['tokyo-small', 'Sensō-ji temple in Tokyo', '50% 50%'],
    ['london-small', 'Tower Bridge in London at dawn', '40% 50%'],
    ['cappadocia-small', 'Hot-air balloons over the valleys of Cappadocia, Türkiye', '50% 60%'],
  ],
];
const SWITCH_MS = 2000;

function HeroPhotos() {
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Each tick moves one frame on, in turn, so a photo stays for three ticks (6 s).
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = window.setTimeout(() => setTick((t) => t + 1), SWITCH_MS);
    return () => window.clearTimeout(timer);
  }, [tick, still]);
  return (
    <div className="hero-photos">
      {frames.map((set, f) => {
        const turns = Math.floor((tick + (frames.length - 1 - f)) / frames.length);
        const current = turns % set.length;
        return (
          <div key={f} className={`hero-frame frame-${f}`}>
            {set.map(([name, alt, focus], n) => {
              // The previous photo stays underneath while the current one fades in over it;
              // the next one is loaded ahead.
              const prev = (current + set.length - 1) % set.length;
              const next = (current + 1) % set.length;
              if (n !== current && n !== prev && n !== next) return null;
              const state = n === current ? ' shown' : n === prev && turns > 0 ? ' prev' : '';
              return (
                <img
                  key={name}
                  className={`hero-slide${state}`}
                  src={photo(name)}
                  title={photoCredit(name)}
                  alt={n === current ? alt : ''}
                  aria-hidden={n === current ? undefined : true}
                  style={{ objectPosition: focus }}
                  fetchPriority={f === 0 && n === 0 ? 'high' : undefined}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

const media = (name: string) => `${import.meta.env.BASE_URL}images/home/${name}`;
const demoText =
  'A trip to Rome being built from five answers: each day on a map with walking routes, then a change asked for in writing and applied.';

/** A looping recording of the real app; a still frame for reduced motion. */
function DemoVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const element = video.current;
    if (!element || still) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setNear(true);
        if (!entry?.isIntersecting) element.pause();
        else if (playing) void element.play().catch(() => undefined);
      },
      { rootMargin: '200px' },
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, [still, playing]);
  if (still)
    return (
      <img src={media('demo-poster.jpg')} alt={demoText} width="1500" height="938" loading="lazy" />
    );
  return (
    <>
      <video
        ref={video}
        src={near ? media('demo.webm') : undefined}
        poster={media('demo-poster.jpg')}
        width="1500"
        height="938"
        muted
        loop
        playsInline
        autoPlay
        aria-label={demoText}
      />
      <button
        type="button"
        className="demo-toggle"
        aria-pressed={!playing}
        onClick={() => {
          const element = video.current;
          if (!element) return;
          if (playing) element.pause();
          else void element.play().catch(() => undefined);
          setPlaying(!playing);
        }}
      >
        {playing ? 'Pause' : 'Play'}
        <span className="visually-hidden"> the demonstration</span>
      </button>
    </>
  );
}

/** Ready-made trips to start from. */
function Discover() {
  const [guides, setGuides] = useState<GuideSummary[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    loadGuides(controller.signal)
      .then(setGuides)
      .catch(() => setGuides([]));
    return () => controller.abort();
  }, []);
  if (guides && !guides.length) return null;
  return (
    <section className="home-block home-discover" aria-labelledby="discover-title">
      <div className="home-section-head">
        <div>
          <h2 id="discover-title">Not sure where to go?</h2>
          <p>Start from a trip we’ve already planned, then make it yours.</p>
        </div>
        <Link className="text-link" to="/guides">
          All trip guides →
        </Link>
      </div>
      <ul className="discover-grid" aria-label="Trip guides" aria-busy={!guides}>
        {(guides ?? Array.from({ length: 4 }, () => null)).slice(0, 4).map((g, n) =>
          g ? (
            <li key={g.slug}>
              <Link className="discover-card" to={`/guides/${g.slug}`}>
                <span className="discover-photo">
                  <img
                    src={photo(`${g.photo}-small`)}
                    title={photoCredit(g.photo)}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                  />
                  <span className="discover-days">{g.days} days</span>
                </span>
                <span className="discover-body">
                  <strong>{g.city}</strong>
                  <span className="discover-country">{g.country}</span>
                  <span className="discover-stops">{g.highlights.slice(0, 3).join(' · ')}</span>
                  <span className="discover-cost">
                    About {guideCost(g)} <small>for sights, food and local travel</small>
                  </span>
                </span>
              </Link>
            </li>
          ) : (
            <li key={n} className="discover-card skeleton" aria-hidden="true">
              <span className="discover-photo" />
              <span className="discover-body">
                <span className="skeleton-line" />
                <span className="skeleton-line short" />
              </span>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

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
        <div className="hero-copy">
          <h1 id="home-title">Your whole trip, planned in one place</h1>
          <p>
            Named places, meals near your hotel and walking routes for every day of any trip. Change
            anything by writing it. Free, no account needed.
          </p>
          <div className="hero-actions">
            <Link className="button home-start" to="/plan">
              Start planning
            </Link>
            <Link className="text-link" to="/guides">
              or browse trip guides
            </Link>
          </div>
        </div>
        <HeroPhotos />
      </section>

      {now || rows.length ? (
        <div className="home-body">
          {now ? <TodayCard trip={now.trip} open={now.open} /> : null}
          <YourTrips rows={rows} />
        </div>
      ) : null}

      <section className="home-block home-demo" aria-labelledby="demo-title">
        <div className="demo-copy">
          <h2 id="demo-title">From a few answers to a day you can walk</h2>
          <ol className="demo-steps">
            {steps.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
        <figure className="home-preview">
          <DemoVideo />
        </figure>
      </section>

      <Discover />

      <section className="home-block home-features" aria-labelledby="features-title">
        <div className="home-section-head">
          <div>
            <h2 id="features-title">Everything the trip needs</h2>
            <p>Built around what you like, where you’re going and how you travel.</p>
          </div>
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

      <section
        className="home-block home-questions"
        id="questions"
        tabIndex={-1}
        aria-labelledby="questions-title"
      >
        <div className="home-section-head">
          <div>
            <h2 id="questions-title">Questions</h2>
          </div>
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
    </div>
  );
}
