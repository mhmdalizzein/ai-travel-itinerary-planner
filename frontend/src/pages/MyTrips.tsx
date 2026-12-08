import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { useTripDraft } from '../trip-draft';
import catalog from '../demo/catalog.json';
import { useSavedTripOpener } from '../planner/useSavedTripOpener';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { allActivities, estimate, money, unplannedDays, type Plan } from '../planner/model';
import { dateLabel } from '../trips';
export function MyTrips() {
  const { saved, plan, remove, loading, loadError, refreshSaved } = usePlanner();
  useEffect(() => {
    void refreshSaved();
  }, [refreshSaved]);
  const { requestOpen, confirmation, error: openError } = useSavedTripOpener();
  const [pending, setPending] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('recent');
  const [filter, setFilter] = useState('All trips');
  const [notice, setNotice] = useState('');
  const { input, reviewed, planId } = useTripDraft();
  const hasOutline = !!(
    input.destination_id ||
    input.start_date ||
    input.end_date ||
    input.budget_amount ||
    input.interest_ids.length
  );
  const separateOutline = hasOutline && (!plan || planId !== plan.id);
  const outlineCity = catalog.destinations.find(
    (city) => String(city.destination_id) === input.destination_id,
  );
  const today = new Date().toLocaleDateString('en-CA');
  const state = (trip: Plan) =>
    unplannedDays(trip) ? 'Drafts' : trip.details.end_date < today ? 'Past' : 'Upcoming';
  const query = search.trim().toLocaleLowerCase();
  const filtered = saved
    .filter(
      (trip) =>
        (filter === 'All trips' || state(trip) === filter) &&
        `${trip.title} ${trip.details.destination.city_name}`.toLocaleLowerCase().includes(query),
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
      await remove(pending.id, pending.version);
      setNotice(`${pending.title} deleted.`);
      setError('');
      setPending(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This trip could not be deleted.');
      await refreshSaved();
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
          <p>Your saved itineraries and drafts, private to your account.</p>
        </div>
        <Link className="button" to="/plan">
          Plan a trip
        </Link>
      </div>
      {plan ? (
        <div className="continue-trip">
          <div>
            <strong>Continue your open itinerary</strong>
            <p>{plan.title}</p>
          </div>
          <Link className="button secondary" to="/itinerary">
            Continue planning
          </Link>
        </div>
      ) : null}
      {reviewed && plan ? (
        <div className="outline-return">
          <Link className="text-link" to="/trips/review">
            Review trip details
          </Link>
        </div>
      ) : null}
      {separateOutline ? (
        <div className="continue-trip">
          <div>
            <strong>Trip details in progress</strong>
            <p>{outlineCity?.city_name ?? 'Destination to choose'}</p>
          </div>
          <Link className="button secondary" to={reviewed ? '/trips/review' : '/trips/new'}>
            Continue details
          </Link>
        </div>
      ) : null}
      {loadError ? (
        <div className="form-error" role="alert">
          <p>{loadError}</p>
          <button className="text-button" onClick={() => void refreshSaved()}>
            Try again
          </button>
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
      {loading && !saved.length ? (
        <p className="panel-loading" role="status">
          Loading your trips…
        </p>
      ) : saved.length ? (
        <>
          <div className="history-tabs" role="group" aria-label="Filter trip history">
            {['All trips', 'Upcoming', 'Past', 'Drafts'].map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={filter === item}
                onClick={() => setFilter(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="saved-filters">
            <div className="field">
              <label htmlFor="history-search">Search trips</label>
              <input
                id="history-search"
                type="search"
                placeholder="City or trip name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="history-sort">Sort by</label>
              <select id="history-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="recent">Recently saved</option>
                <option value="departure">Departure date</option>
                <option value="name">Trip name</option>
              </select>
            </div>
          </div>
          <p className="saved-result-count" role="status">
            {filtered.length} {filtered.length === 1 ? 'trip' : 'trips'}
          </p>
          <div className="saved-trip-list">
            {filtered.map((trip) => {
              const activities = allActivities(trip),
                total = estimate(activities),
                missing = unplannedDays(trip);
              return (
                <article className="saved-trip" key={trip.id}>
                  <div className="saved-trip-main">
                    <div className="saved-city">
                      <span>{trip.details.destination.city_name}</span>
                      <span className={`trip-state ${missing ? 'is-draft' : ''}`}>
                        {missing ? 'Draft' : state(trip) === 'Past' ? 'Past trip' : 'Upcoming'}
                      </span>
                    </div>
                    <h2>{trip.title}</h2>
                    <p>
                      {dateLabel(trip.details.start_date)} — {dateLabel(trip.details.end_date)}
                    </p>
                    <div className="trip-progress">
                      <progress
                        aria-label={`${trip.title}: days planned`}
                        value={trip.days.length - missing}
                        max={trip.days.length}
                      />
                      <small>
                        {trip.days.length - missing} of {trip.days.length} days planned
                      </small>
                    </div>
                  </div>
                  <div className="saved-trip-cost">
                    <span>{total.unknown || missing ? 'Known estimate' : 'Trip estimate'}</span>
                    <strong>
                      {activities.length ? money(total.known, trip.details.currency_code) : '—'}
                    </strong>
                    <small>
                      {activities.length
                        ? `${activities.length} activities`
                        : 'No activities added'}
                    </small>
                  </div>
                  <div className="saved-actions">
                    <button className="button" onClick={() => requestOpen(trip.id)}>
                      Open trip
                    </button>
                    <button
                      className="button secondary delete-trip"
                      onClick={() => setPending(trip)}
                    >
                      Delete trip
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          {!filtered.length ? (
            <div className="empty-search">
              <h2>No matching trips</h2>
              <p>Try another search or filter.</p>
              <button
                className="text-button"
                onClick={() => {
                  setSearch('');
                  setFilter('All trips');
                }}
              >
                Clear filters
              </button>
            </div>
          ) : null}
        </>
      ) : !loadError ? (
        <div className="saved-empty">
          <h2>No saved trips yet</h2>
          <p>Plan an itinerary and save it to find it here the next time you sign in.</p>
          <Link className="button" to="/plan">
            Plan your first trip
          </Link>
        </div>
      ) : null}
      {confirmation}
      <ConfirmDialog
        open={!!pending}
        title="Delete this trip?"
        confirmLabel="Delete trip"
        cancelLabel="Keep trip"
        destructive
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void erase()}
      >
        <p>
          <strong>{pending?.title}</strong> will be deleted from your account. An open working
          version will stay available until you close it.
        </p>
      </ConfirmDialog>
    </section>
  );
}
