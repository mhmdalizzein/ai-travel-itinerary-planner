import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { homeTrips, TodayCard, YourTrips } from '../home/YourTrips';
import {
  guideCost,
  guideCountries,
  guidePhoto,
  guideRoute,
  loadGuides,
  type GuideSummary,
} from '../guides/guides';

/** Four guides from four parts of the world, routes through several cities first. */
function featured(guides: GuideSummary[]) {
  const ordered = [...guides].sort((a, b) => guideRoute(b).length - guideRoute(a).length);
  const seen = new Set<string>();
  const picks = ordered.filter((g) => {
    const key = g.continent ?? g.slug;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...picks, ...ordered.filter((g) => !picks.includes(g))].slice(0, 4);
}
import { photoCredit } from '../home/city-photos';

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
const features: { title: string; text: string }[] = [
  {
    title: 'Real places, day by day',
    text: 'Named sights, restaurants and cafés from OpenStreetMap and Wikipedia, grouped by area so you are not crossing the city all day.',
  },
  {
    title: 'A map with walking routes',
    text: 'Every day on a map, with the walk between stops, distances and a directions link. Walking times are estimates.',
  },
  {
    title: 'Change it by writing',
    text: '“Make day 2 easier”, “it’s raining on day 3”, “skip the museum”. You see the change before it is applied, and you can undo it.',
  },
  {
    title: 'Lock what matters',
    text: 'Lock a stop, or its time too, and every later change keeps it.',
  },
  {
    title: 'Whole days, not just sights',
    text: 'Breakfast near your hotel, lunch and dinner nearby, time to rest, and your arrival and departure fitted around flight or train times.',
  },
  {
    title: 'Ready to go',
    text: 'Weather for your dates, a packing list, ways to get there, flight and hotel search links, a calendar file and a share link.',
  },
];

const media = (name: string) => `${import.meta.env.BASE_URL}images/home/${name}`;
const demoText =
  'A trip to Rome being built from five answers: each day on a map with walking routes, then a change asked for in writing and applied.';

/** A looping recording of the real app; a still frame for reduced motion. */
function HeroDemo() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(true);
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const element = video.current;
    if (!element || still) return;
    // Plays only while it is on screen, so it never competes with scrolling elsewhere.
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) element.pause();
      else if (playing) void element.play().catch(() => undefined);
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, [still, playing]);
  return (
    <figure className="hero-demo">
      {still ? (
        <img src={media('demo-poster.jpg')} alt={demoText} width="1500" height="938" />
      ) : (
        <>
          <video
            ref={video}
            src={media('demo.webm')}
            poster={media('demo-poster.jpg')}
            width="1500"
            height="938"
            muted
            loop
            playsInline
            autoPlay
            preload="auto"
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
            <span className="visually-hidden"> the walkthrough</span>
          </button>
        </>
      )}
    </figure>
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
          All trip guides
        </Link>
      </div>
      <ul className="discover-grid" aria-label="Trip guides" aria-busy={!guides}>
        {(guides ? featured(guides) : Array.from({ length: 4 }, () => null)).map((g, n) =>
          g ? (
            <li key={g.slug}>
              <Link className="discover-card" to={`/guides/${g.slug}`}>
                <span className="discover-photo">
                  <img
                    src={guidePhoto(g)}
                    title={g.photo ? photoCredit(g.photo) : 'Photo: Wikipedia'}
                    referrerPolicy="no-referrer"
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
                  />
                </span>
                <span className="discover-body">
                  <strong>{g.title}</strong>
                  <span className="discover-country">{guideCountries(g)}</span>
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
        <HeroDemo />
      </section>

      {now || rows.length ? (
        <div className="home-body">
          {now ? <TodayCard trip={now.trip} open={now.open} /> : null}
          <YourTrips rows={rows} />
        </div>
      ) : null}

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
