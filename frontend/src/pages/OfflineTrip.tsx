import { useAuth } from '../auth';
import { today } from '../planner/live';
import { ItineraryPreview } from '../planner/ItineraryPreview';
import type { OfflineCopy } from '../planner/offline';
import { dateLabel } from '../trips';

/** Without a connection: the trip kept on this device, read-only. */
export function OfflineTrip({ copy }: { copy: OfflineCopy }) {
  const { refresh } = useAuth();
  const state = today(copy.plan, new Date());
  return (
    <section className="offline-trip" aria-labelledby="offline-heading">
      <header className="offline-head">
        <h1 id="offline-heading">You’re offline</h1>
        <p>
          This is the copy of “{copy.plan.title}” kept on this device on{' '}
          {dateLabel(copy.saved_at.slice(0, 10))}. Changes, maps and directions need a connection.
        </p>
        <button className="button secondary" type="button" onClick={() => void refresh()}>
          Try to connect again
        </button>
      </header>
      {state.phase === 'during' && state.dayNumber > 0 ? (
        <div className="offline-today" role="group" aria-label="Today">
          <p>
            <strong>Today is day {state.dayNumber}.</strong>{' '}
            {state.now ? `Now: ${state.now.title} until ${state.now.end_time}. ` : ''}
            {state.next
              ? `Next: ${state.next.title} at ${state.next.start_time}.`
              : 'Nothing else is planned today.'}
          </p>
        </div>
      ) : null}
      <ItineraryPreview shared={copy.plan} />
    </section>
  );
}
