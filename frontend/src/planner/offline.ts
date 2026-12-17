import type { Plan } from './model';

/** One trip the traveller chose to keep on this device, readable without a connection.
 * It stays until they remove it or sign out. */
const KEY = 'itinerary.offline';

export type OfflineCopy = { user_id: number; saved_at: string; plan: Plan };

export function offlineCopy(): OfflineCopy | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (
      value &&
      typeof value.user_id === 'number' &&
      typeof value.saved_at === 'string' &&
      value.plan &&
      typeof value.plan.id === 'string' &&
      Array.isArray(value.plan.days) &&
      value.plan.details?.destination
    )
      return value as OfflineCopy;
  } catch {
    // Unreadable or blocked storage: no copy.
  }
  return null;
}

export function keepOffline(plan: Plan, userId: number) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ user_id: userId, saved_at: new Date().toISOString(), plan }),
    );
    window.dispatchEvent(new Event('offline-copy'));
    return true;
  } catch {
    return false; // storage full or blocked
  }
}

export function dropOffline() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to remove
  }
  window.dispatchEvent(new Event('offline-copy'));
}

/** Keep the copy current while the kept trip is open and being changed. */
export function refreshOffline(plan: Plan, userId: number) {
  const copy = offlineCopy();
  if (!copy || copy.plan.id !== plan.id || copy.user_id !== userId) return;
  if (JSON.stringify(copy.plan) === JSON.stringify(plan)) return;
  keepOffline(plan, userId);
}
