import { useEffect, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { Arrow } from './Arrow';
import { isDemo } from '../config';
import { usePlanner } from '../planner/context';

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="Itinerary home">
      <svg width="27" height="30" viewBox="0 0 27 30" fill="none" aria-hidden="true">
        <path
          d="m2 5 7-3 9 3 7-3v23l-7 3-9-3-7 3V5Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M9 2v23M18 5v23" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <span>
        Itinerary<span className="brand-caption">Travel planner</span>
      </span>
    </Link>
  );
}

export function RouteFocus() {
  const { pathname } = useLocation();
  useEffect(() => {
    const titles: Record<string, string> = {
      '/': 'Travel planner',
      '/login': 'Sign in',
      '/guest': 'Guest access',
      '/register': 'Create an account',
      '/start': 'Guest access',
      '/plan': 'Plan a trip',
      '/example': 'Rome example',
      '/workspace': 'Your workspace',
      '/trips/new': 'Plan a trip',
      '/trips/review': 'Your trip details',
      '/generating': 'Preparing your itinerary',
      '/itinerary': 'Your itinerary',
      '/budget': 'Budget estimate',
      '/my-trips': 'My trips',
      '/account': isDemo ? 'Browser storage' : 'Account',
      '/help': 'Help',
    };
    document.title = `${titles[pathname] ?? (pathname.startsWith('/itinerary/day/') ? (pathname.endsWith('/edit') ? 'Edit your day' : 'Daily plan') : 'Page not found')} — Itinerary`;
    document.getElementById('main-content')?.focus();
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function Header() {
  const { user, ready } = useAuth();
  const { plan } = usePlanner();
  const { pathname } = useLocation();
  if (isDemo)
    return (
      <header className="site-header guest-header">
        <div className="header-brand">
          <Brand />
          {ready && user ? <span className="guest-status">Guest mode</span> : null}
        </div>
        <nav aria-label="Main navigation">
          {pathname === '/' ? (
            <a
              className="nav-link"
              href="#how-it-works"
              onClick={(event) => {
                event.preventDefault();
                const section = document.getElementById('how-it-works');
                section?.focus({ preventScroll: true });
                section?.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'instant'
                    : 'smooth',
                });
              }}
            >
              How it works
            </a>
          ) : null}
          {plan ? (
            <NavLink className="nav-link" to="/itinerary">
              Itinerary
            </NavLink>
          ) : null}
          <NavLink className="nav-link" to="/my-trips">
            My trips
          </NavLink>
          {user ? (
            <NavLink className="nav-link" to="/workspace">
              Workspace
            </NavLink>
          ) : null}
          {ready && user ? (
            <NavLink className="nav-link" to="/account">
              Browser storage
            </NavLink>
          ) : null}
          <NavLink className="nav-link" to="/login">
            Sign in
          </NavLink>
          {!user ? (
            <NavLink className="button secondary header-account-link" to="/register">
              Create account
            </NavLink>
          ) : null}
        </nav>
      </header>
    );
  return (
    <header className="site-header">
      <Brand />
      <nav aria-label="Main navigation">
        {ready && user ? (
          <Link className="nav-link" to="/account">
            Account
          </Link>
        ) : null}
        {ready && user ? (
          <Link className="nav-link" to="/workspace">
            Your workspace <Arrow />
          </Link>
        ) : (
          <Link className="nav-link" to="/login">
            Sign in <Arrow />
          </Link>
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
