import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { useSavedTripOpener } from '../planner/useSavedTripOpener';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  allActivities,
  estimate,
  isSample,
  money,
  unplannedDays,
  type Plan,
} from '../planner/model';
import { dateLabel } from '../trips';
export function MyTrips() {
  const { user } = useAuth();
  const { saved, plan, remove, storageError } = usePlanner();
  const { requestOpen, confirmation, error: openError } = useSavedTripOpener();
  const [pending, setPending] = useState<Plan | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(''),
    [sort, setSort] = useState('recent'),
    [notice, setNotice] = useState('');
  if (!user) return <Navigate to="/start?goal=trips" replace />;
  const query = search.trim().toLocaleLowerCase();
  const filtered = saved
    .filter((p) =>
      `${p.title} ${p.details.destination.city_name}`.toLocaleLowerCase().includes(query),
    )
    .sort((a, b) =>
      sort === 'departure'
        ? a.details.start_date.localeCompare(b.details.start_date)
        : sort === 'name'
          ? a.title.localeCompare(b.title)
          : (b.saved_at ?? '').localeCompare(a.saved_at ?? ''),
    );
  async function erase() {
    if (!pending) return;
    setBusy(true);
    try {
      await remove(pending.id);
      setNotice(`${pending.title} removed from saved trips.`);
      setPending(null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The copy could not be removed.');
      setPending(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="planner-page saved-page">
      <div className="page-heading-row">
        <div>
          <h1>My trips</h1>
          <p>Saved on this device, in this browser.</p>
        </div>
        <Link className="button" to="/start?goal=new">
          Plan a trip
        </Link>
      </div>
      {storageError ? (
        <div className="storage-warning" role="status">
          <p>{storageError}</p>
          <Link className="text-link" to="/account">
            Open browser storage
          </Link>
        </div>
      ) : null}
      {error || openError ? (
        <p className="form-error" role="alert">
          {error || openError}
        </p>
      ) : null}
      {notice ? (
        <p className="success-note" role="status">
          {notice}
        </p>
      ) : null}
      {saved.length ? (
        <>
          <div className="saved-filters">
            <div className="field">
              <label htmlFor="trip-search">Search saved trips</label>
              <input
                id="trip-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="City or trip name"
              />
            </div>
            <div className="field">
              <label htmlFor="trip-sort">Sort by</label>
              <select id="trip-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="recent">Recently saved</option>
                <option value="departure">Departure date</option>
                <option value="name">Trip name</option>
              </select>
            </div>
          </div>
          <p className="saved-result-count" role="status">
            {filtered.length} {filtered.length === 1 ? 'trip' : 'trips'}
            {query ? ` matching “${search.trim()}”` : ''}
          </p>
        </>
      ) : null}
      {!saved.length ? (
        <div className="saved-empty">
          <h2>No saved trips yet</h2>
          <p>Save an itinerary or an unfinished draft and it will appear here.</p>
          <Link className="button secondary" to="/start?goal=example">
            Explore the Rome example
          </Link>
          {plan ? (
            <Link className="text-link" to="/itinerary">
              Return to your open itinerary
            </Link>
          ) : null}
        </div>
      ) : !filtered.length ? (
        <div className="empty-search">
          <h2>No matching trips</h2>
          <p>Try a different city or name.</p>
          <button className="text-button" onClick={() => setSearch('')}>
            Clear search
          </button>
        </div>
      ) : (
        <div className="saved-trip-list">
          {filtered.map((trip) => {
            const total = estimate(allActivities(trip)),
              missing = unplannedDays(trip);
            return (
              <article className="saved-trip" key={trip.id}>
                <div className="saved-trip-main">
                  <p className="saved-city">
                    {trip.details.destination.city_name}
                    {isSample(trip) ? <span className="sample-tag">Example</span> : null}
                    {missing ? <span className="draft-label">Draft</span> : null}
                  </p>
                  <h2>{trip.title}</h2>
                  <p>
                    {dateLabel(trip.details.start_date)} — {dateLabel(trip.details.end_date)}
                  </p>
                  <small>
                    {trip.days.length - missing} of {trip.days.length} days planned
                  </small>
                </div>
                <div className="saved-trip-cost">
                  <span>{total.unknown || missing ? 'Known costs' : 'Estimate'}</span>
                  <strong>{money(total.known, trip.details.currency_code)}</strong>
                  {total.unknown ? <small>{total.unknown} estimates missing</small> : null}
                </div>
                <div className="saved-actions">
                  <button className="button secondary" onClick={() => requestOpen(trip.id)}>
                    Open trip
                  </button>
                  <button className="text-button remove-action" onClick={() => setPending(trip)}>
                    Remove saved copy
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="local-storage-note">
        Anyone using this browser can open these trips.{' '}
        <Link to="/account">Back up or manage browser storage</Link>.
      </p>
      {confirmation}
      <ConfirmDialog
        open={pending !== null}
        title="Remove saved trip?"
        confirmLabel="Yes, remove trip"
        cancelLabel="Keep trip"
        destructive
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void erase()}
      >
        <p>
          <strong>{pending?.title}</strong> will be removed from this browser’s saved trips. An open
          working version will stay open.
        </p>
      </ConfirmDialog>
    </section>
  );
}
