import { useTripDraft } from '../trip-draft';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { accountLink } from '../account-entry';

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Itinerary home">
      <svg width="22" height="25" viewBox="0 0 27 30" fill="none" aria-hidden="true">
        <path
          d="m2 5 7-3 9 3 7-3v23l-7 3-9-3-7 3V5Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M9 2v23M18 5v23" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <span>Itinerary</span>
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
      '/photo-credits': 'Photo credits',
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
    };
    document.title = `${titles[pathname] ?? (pathname.startsWith('/guides/') ? 'Trip guide' : pathname.startsWith('/itinerary/day/') ? (pathname.endsWith('/edit') ? 'Edit your day' : 'Daily plan') : 'Page not found')} — Itinerary`;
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
  return (
    <header className="site-header">
      <Brand />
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
          <NavLink className="button secondary header-account-link" to="/account">
            Account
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
