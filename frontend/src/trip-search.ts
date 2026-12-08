import catalog from './demo/catalog.json';
import { dayCount, type TripInput } from './trips';

export type TripSearch = Pick<TripInput, 'destination_id' | 'start_date' | 'end_date'>;

export function tripSearchFromState(state: unknown): TripSearch | null {
  if (!state || typeof state !== 'object' || !('tripSearch' in state)) return null;
  const value = state.tripSearch;
  if (!value || typeof value !== 'object') return null;
  const fields = value as Record<string, unknown>;
  const { destination_id, start_date, end_date } = fields;
  if (
    typeof destination_id !== 'string' ||
    typeof start_date !== 'string' ||
    typeof end_date !== 'string' ||
    !catalog.destinations.some((city) => String(city.destination_id) === destination_id)
  )
    return null;
  const count = dayCount(start_date, end_date);
  if (count === null || count > catalog.rules.max_days) return null;
  return { destination_id, start_date, end_date };
}
