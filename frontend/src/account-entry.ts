import { tripSearchFromState } from './trip-search';

const destinations = {
  workspace: '/my-trips',
  planner: '/plan',
  details: '/trips/new',
  example: '/start?goal=example',
  trips: '/my-trips',
  account: '/account',
  itinerary: '/itinerary',
  flights: '/flights',
  review: '/trips/review',
} as const;
export function accountEntry(params: URLSearchParams) {
  const candidate = params.get('next');
  const goal =
    candidate && Object.hasOwn(destinations, candidate)
      ? (candidate as keyof typeof destinations)
      : 'workspace';
  return {
    goal,
    destination: destinations[goal],
    query: goal === 'workspace' ? '' : `?next=${goal}`,
  };
}

export function accountLink(
  location: { pathname: string; search: string; state: unknown },
  path: '/login' | '/register',
  keepPlanner = false,
) {
  if (location.pathname !== '/login' && location.pathname !== '/register') {
    const next =
      location.pathname === '/flights'
        ? 'flights'
        : location.pathname.startsWith('/itinerary') || location.pathname === '/budget'
          ? 'itinerary'
          : location.pathname === '/trips/review'
            ? 'review'
            : location.pathname === '/trips/new'
              ? 'details'
              : location.pathname === '/plan' || (location.pathname === '/' && keepPlanner)
                ? 'planner'
                : null;
    return { to: next ? `${path}?next=${next}` : path };
  }
  const entry = accountEntry(new URLSearchParams(location.search));
  const tripSearch = tripSearchFromState(location.state);
  return {
    to: `${path}${entry.query}`,
    state: entry.goal === 'details' && tripSearch ? { tripSearch } : undefined,
  };
}
