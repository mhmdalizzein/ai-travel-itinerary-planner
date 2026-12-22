import { Avatar } from './Avatar';
import { dateLabel } from '../trips';
import { useTripDraft } from '../trip-draft';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { accountLink } from '../account-entry';

/** The mark: a route winding from where you start to where you're going. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path
        d="M9 32c4-1 6-4 6-8s3-6 7-6 5-2 5-5"
        fill="none"
        stroke="var(--brand)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="9" cy="32" r="4.2" fill="var(--bg)" stroke="var(--brand)" strokeWidth="3" />
      <circle className="logo-destination" cx="27" cy="11" r="6.5" fill="var(--accent)" />
      <circle cx="27" cy="11" r="2.4" fill="var(--bg)" />
    </svg>
  );
}

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Itinerary home">
      <LogoMark />
      <span>itinerary</span>
    </Link>
  );
}

export function RouteFocus() {
  const { pathname, search, key, hash } = useLocation();
  useEffect(() => {
    const titles: Record<string, string> = {
      '/': 'Travel planner',
      '/login': 'Sign in',
      '/guest': 'Sign in',
      '/register': 'Create an account',
      '/start': 'Start a trip',
      '/plan': 'Plan a trip',
      '/guides': 'Trip guides',
      '/today': 'Today',
      '/verify-email': 'Confirm your email',
      '/example': 'Rome example',
      '/workspace': 'My trips',
      '/trips/new': 'Plan a trip',
      '/trips/review': 'Your trip details',
      '/trips/preferences': 'Your travel style',
      '/generating': 'Preparing your itinerary',
      '/itinerary': 'Your itinerary',
      '/budget': 'Budget estimate',
      '/flights': 'Flights',
      '/hotels': 'Hotels',
      '/packing': 'Packing list',
      '/forgot-password': 'Reset your password',
      '/reset-password': 'Choose a new password',
      '/my-trips': 'My trips',
      '/account': 'Account',
      '/account/settings': 'Settings',
    };
    document.title = `${titles[pathname] ?? (pathname.startsWith('/guides/') ? 'Trip guide' : pathname.startsWith('/itinerary/day/') ? (pathname.endsWith('/edit') ? 'Edit your day' : 'Daily plan') : 'Page not found')} — Itinerary`;
    // Search results and shared links show the page's own summary.
    const summaries: Record<string, string> = {
      '/': 'Plan any trip day by day: real places, meals near your hotel, walking routes on a map, weather and packing. Free, no account needed.',
      '/plan':
        'Five short questions — where, when, budget, what you love and what to skip — then a day-by-day plan you can change by writing.',
      '/guides':
        'Ready-made trip guides with real places, daily routes and typical costs. Start from one and make it yours.',
      '/example':
        'Three days in Rome, planned day by day with a map, walking routes and costs: see what a finished trip looks like.',
    };
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', summaries[pathname] ?? summaries['/']);
    document.getElementById('main-content')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);
  // A link to the page you are already on (a tab clicked again, "Plan a trip" while
  // planning) also starts at the top. Links to a section (#trip-chat) keep their target,
  // and in-page changes that only replace the address (choosing a day) do not jump.
  const seen = useRef({ key, address: pathname + search });
  useEffect(() => {
    const before = seen.current;
    seen.current = { key, address: pathname + search };
    if (before.key !== key && before.address === pathname + search && !hash) window.scrollTo(0, 0);
  }, [key, pathname, search, hash]);
  return null;
}

export function Header() {
  const { input } = useTripDraft();
  const keepPlanner = !!(
    input.destination_id ||
    input.start_date ||
    input.end_date ||
    input.budget_amount ||
    input.interest_ids.length
  );
  const { user } = useAuth();
  const { plan } = usePlanner();
  const location = useLocation();
  const { pathname } = location;
  const planning = ['/plan', '/trips/new', '/trips/review', '/start', '/generating'].some(
    (path) => pathname === path || pathname.startsWith(path + '/'),
  );
  // On a trip's own pages the bar names the trip and offers to share it.
  const tripPage =
    Boolean(plan) &&
    ['/itinerary', '/budget', '/flights', '/hotels', '/packing', '/today'].some(
      (path) => pathname === path,
    );
  return (
    <header className="site-header" data-trip={tripPage || undefined}>
      <Brand />
      {tripPage && plan ? (
        <p className="header-trip">
          <strong>{plan.title}</strong>
          <span>
            {dateLabel(plan.details.start_date)} – {dateLabel(plan.details.end_date)}
          </span>
        </p>
      ) : null}
      <nav className="primary-nav" aria-label="Main navigation">
        <NavLink end className="nav-link" to="/">
          Home
        </NavLink>
        <NavLink className={`nav-link${planning ? ' active' : ''}`} to="/plan">
          Plan a trip
        </NavLink>
        <NavLink className="nav-link" to="/guides">
          Guides
        </NavLink>
        {user ? (
          <NavLink className="nav-link" to="/my-trips">
            My trips
          </NavLink>
        ) : null}
        {plan ? (
          <NavLink className="nav-link" to="/itinerary">
            Current trip
          </NavLink>
        ) : null}
        {user ? (
          <NavLink className="header-avatar-link" to="/account" aria-label="Account">
            <Avatar user={user} size={40} />
          </NavLink>
        ) : (
          <NavLink
            className="button header-account-link"
            {...accountLink(location, '/login', keepPlanner)}
          >
            Sign in
          </NavLink>
        )}
      </nav>
    </header>
  );
}

export function SessionGate({ children }: { children: ReactNode }) {
  const { ready, error, refresh } = useAuth();
  if (!ready)
    return (
      <div className="page-message" role="status">
        Loading…
      </div>
    );
  if (error)
    return (
      <div className="page-message">
        <h1>We couldn’t connect just now.</h1>
        <p role="alert">{error}</p>
        <button className="button" onClick={() => void refresh()}>
          Try again
        </button>
      </div>
    );
  return children;
}
