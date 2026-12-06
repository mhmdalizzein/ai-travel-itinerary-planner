const destinations = {
  workspace: '/workspace',
  details: '/trips/new',
  example: '/itinerary',
  trips: '/my-trips',
  account: '/account',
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
    guestPath: `/start?goal=${goal}`,
  };
}
