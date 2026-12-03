import { ApiError, type Session, type User } from '../api';
import { normalizeBudget, validateTrip, type Catalog, type TripInput } from '../trips';
import { savedPlans } from '../planner/storage';
import rawCatalog from './catalog.json';

const catalog = rawCatalog as Catalog;
const key = 'itinerary.demo.profile.v1';
let memory: User | null = null;
function user(): User | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    return value &&
      typeof value.user_id === 'number' &&
      typeof value.full_name === 'string' &&
      typeof value.email === 'string'
      ? value
      : memory;
  } catch {
    return memory;
  }
}
function session(): Session {
  return { user: user(), csrf_token: 'browser-demo-no-server-token' };
}

export async function demoRequest<T>(
  path: string,
  options: { body?: unknown; signal?: AbortSignal },
): Promise<T> {
  options.signal?.throwIfAborted();
  const body = (options.body ?? {}) as Record<string, unknown>;
  let result: unknown;
  if (path === '/session') result = session();
  else if (path === '/auth/login' || path === '/auth/register') {
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    const name = String(
      body.full_name || (email === 'maya@example.test' ? 'Maya Haddad' : 'Demo traveler'),
    ).trim();
    if (!email || !name || !body.password)
      throw new ApiError('Please complete the fields to continue.', 422);
    let hash = 0;
    for (const char of email) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    memory = { user_id: hash || 1, full_name: name.slice(0, 100), email };
    // Passwords are neither persisted nor transmitted by this frontend demo.
    try {
      sessionStorage.setItem(key, JSON.stringify(memory));
    } catch {
      /* memory-only preview */
    }
    result = session();
  } else if (path === '/auth/logout') {
    memory = null;
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* memory-only preview */
    }
    result = { message: 'You have signed out of the demo.' };
  } else {
    const current = user();
    if (!current) throw new ApiError('Please enter the demo to continue.', 401);
    if (path === '/catalog') result = structuredClone(catalog);
    else if (path === '/workspace')
      result = { user: current, saved_trip_count: savedPlans(current.user_id).length };
    else if (path === '/account') result = { user: current };
    else if (path === '/trip-details/validate') {
      const input = { ...body, destination_id: String(body.destination_id ?? '') } as TripInput;
      const fields = validateTrip(input, catalog);
      if (Object.keys(fields).length)
        throw new ApiError('Please check the highlighted fields.', 422, fields);
      const start = Date.parse(`${input.start_date}T00:00:00Z`),
        end = Date.parse(`${input.end_date}T00:00:00Z`);
      result = {
        trip_details: {
          destination: catalog.destinations.find(
            (city) => String(city.destination_id) === input.destination_id,
          ),
          start_date: input.start_date,
          end_date: input.end_date,
          day_count: (end - start) / 86400000 + 1,
          budget_amount: normalizeBudget(input.budget_amount),
          currency_code: input.currency_code,
          interests: catalog.interests.filter((interest) =>
            input.interest_ids.includes(interest.interest_id),
          ),
          traveler_count: 1,
        },
      };
    } else throw new ApiError('This action is not part of the frontend preview.', 404);
  }
  options.signal?.throwIfAborted();
  return result as T;
}
