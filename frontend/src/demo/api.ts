import { ApiError, type Session, type User } from '../api';
import { normalizeBudget, validateTrip, type Catalog, type TripInput } from '../trips';
import { clearGuestWork, savedPlans, writeSavedPlans } from '../planner/storage';
import rawCatalog from './catalog.json';

const catalog = rawCatalog as Catalog;
const key = 'itinerary.guest.session.v1';
const legacyKey = 'itinerary.demo.profile.v1';
const guest: User = { user_id: 0, full_name: 'Guest', kind: 'guest' };
let memory: User | null = null;
function user(): User | null {
  try {
    return sessionStorage.getItem(key) === 'active' ? guest : memory;
  } catch {
    return memory;
  }
}
function session(): Session {
  return { user: user(), csrf_token: 'browser-local-no-server-token' };
}

function migrateSavedTrips() {
  // Preserve valid local trips from the previous frontend without restoring its
  // sample identity. Remove the marker only after a successful copy, so a full
  // browser store can be retried. This runs on explicit guest entry only.
  try {
    const previous = JSON.parse(sessionStorage.getItem(legacyKey) ?? 'null');
    if (Number.isInteger(previous?.user_id) && previous.user_id > 0) {
      const old = savedPlans(previous.user_id);
      const current = savedPlans(0);
      const ids = new Set(current.map((plan) => plan.id));
      const missing = old.filter((plan) => !ids.has(plan.id));
      if (missing.length) writeSavedPlans(0, [...current, ...missing]);
    }
    sessionStorage.removeItem(legacyKey);
  } catch {
    // Guest entry remains available even when browser storage is blocked.
  }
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
    throw new ApiError(
      'Online sign-in and account creation are not available on this site yet. Continue as a guest to use the planner.',
      503,
    );
  } else if (path === '/auth/guest') {
    migrateSavedTrips();
    memory = guest;
    try {
      sessionStorage.setItem(key, 'active');
    } catch {
      /* memory-only guest session */
    }
    result = session();
  } else if (path === '/auth/logout') {
    clearGuestWork();
    memory = null;
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* memory-only guest session */
    }
    result = { message: 'You have left guest mode.' };
  } else {
    const current = user();
    if (!current) throw new ApiError('Continue as a guest to open your travel workspace.', 401);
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
