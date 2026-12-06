import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { normalizeBudget } from '../trips';
import type { Activity } from './model';
import { minutes } from './model';
import { useUnsavedForm } from '../components/UnsavedForms';
import { ConfirmDialog } from '../components/ConfirmDialog';

type Kind = 'activity' | 'food' | 'both';
export function ActivityForm({
  initial,
  currency,
  onSubmit,
  onCancel,
}: {
  initial?: Activity;
  currency: string;
  onSubmit: (activity: Activity) => string | null;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    feedback = useRef<HTMLDivElement>(null);
  const heading = useId();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [start, setStart] = useState(initial?.start_time ?? '');
  const [end, setEnd] = useState(initial?.end_time ?? '');
  const hasFood = initial?.costs.some((c) => c.category === 'food'),
    hasActivity = initial?.costs.some((c) => c.category === 'activity');
  const [kind, setKind] = useState<Kind>(
    hasFood && hasActivity ? 'both' : hasFood ? 'food' : 'activity',
  );
  const [activityAmount, setActivityAmount] = useState(
    initial?.costs.find((c) => c.category === 'activity')?.estimated_amount ?? '',
  );
  const [foodAmount, setFoodAmount] = useState(
    initial?.costs.find((c) => c.category === 'food')?.estimated_amount ?? '',
  );
  const [travelCost, setTravelCost] = useState(
    initial?.costs.find((c) => c.category === 'local_travel')?.estimated_amount ?? '',
  );
  const [travel, setTravel] = useState(
    initial?.travel_minutes_before == null ? '' : String(initial.travel_minutes_before),
  );
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [place, setPlace] = useState(initial?.place?.name ?? '');
  const [latitude, setLatitude] = useState(
    initial?.place?.latitude == null ? '' : String(initial.place.latitude),
  );
  const [longitude, setLongitude] = useState(
    initial?.place?.longitude == null ? '' : String(initial.place.longitude),
  );
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [discard, setDiscard] = useState(false);
  const snapshot = JSON.stringify([
    title,
    start,
    end,
    kind,
    activityAmount,
    foodAmount,
    travelCost,
    travel,
    notes,
    place,
    latitude,
    longitude,
  ]);
  const [original] = useState(snapshot);
  const dirty = original !== snapshot;
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  useUnsavedForm(dirty);
  function cancel() {
    if (dirty) setDiscard(true);
    else onCancel();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const invalid: Record<string, string> = {};
    if (!title.trim() || title.trim().length > 150)
      invalid['activity-title'] = 'Enter a name using 1–150 characters.';
    try {
      minutes(start);
    } catch {
      invalid['activity-start'] = 'Choose a start time.';
    }
    try {
      minutes(end);
    } catch {
      invalid['activity-end'] = 'Choose an end time.';
    }
    if (!invalid['activity-start'] && !invalid['activity-end'] && minutes(end) <= minutes(start))
      invalid['activity-end'] = 'Choose an end time after the start time.';
    const amounts = [
      [kind !== 'food', 'activity-amount', activityAmount],
      [kind !== 'activity', 'food-amount', foodAmount],
      [true, 'travel-amount', travelCost],
    ] as const;
    for (const [applicable, field, value] of amounts) {
      if (!applicable || !value.trim()) continue;
      const normalized = normalizeBudget(value);
      if (!normalized)
        invalid[field] =
          'Enter a nonnegative amount with up to two decimal places, or leave it blank.';
      else if (currency === 'JPY' && !normalized.endsWith('.00'))
        invalid[field] = 'Use a whole amount for Japanese yen.';
    }
    if (travel.trim() && (!/^\d+$/.test(travel.trim()) || Number(travel) > 1440))
      invalid['travel-minutes'] = 'Use a whole number from 0 to 1,440 minutes, or leave it blank.';
    if (place.trim().length > 150)
      invalid['activity-place'] = 'Keep the place name within 150 characters.';
    const coords = latitude.trim() !== '' || longitude.trim() !== '';
    if (
      coords &&
      (!place.trim() ||
        latitude.trim() === '' ||
        longitude.trim() === '' ||
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(latitude.trim()) ||
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(longitude.trim()) ||
        Math.abs(Number(latitude)) > 90 ||
        Math.abs(Number(longitude)) > 180)
    )
      invalid['activity-latitude'] =
        'Add a place name and both coordinates. Latitude is −90 to 90; longitude is −180 to 180.';
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      setError('Check the highlighted details.');
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    const costs = [
      ...(kind !== 'food'
        ? [
            {
              category: 'activity' as const,
              estimated_amount: activityAmount.trim() ? normalizeBudget(activityAmount)! : null,
              estimate_source: 'Your estimate',
            },
          ]
        : []),
      ...(kind !== 'activity'
        ? [
            {
              category: 'food' as const,
              estimated_amount: foodAmount.trim() ? normalizeBudget(foodAmount)! : null,
              estimate_source: 'Your estimate',
            },
          ]
        : []),
      {
        category: 'local_travel' as const,
        estimated_amount: travelCost.trim() ? normalizeBudget(travelCost)! : null,
        estimate_source: 'Your estimate',
      },
    ];
    const nextPlace = place.trim()
      ? {
          name: place.trim(),
          latitude: coords ? Number(latitude) : null,
          longitude: coords ? Number(longitude) : null,
        }
      : null;
    const samePlace =
      nextPlace?.name === initial?.place?.name &&
      nextPlace?.latitude === initial?.place?.latitude &&
      nextPlace?.longitude === initial?.place?.longitude;
    const activity: Activity = {
      activity_id: initial?.activity_id ?? `custom-${crypto.randomUUID()}`,
      place_id: samePlace ? (initial?.place_id ?? null) : null,
      sequence_no: initial?.sequence_no ?? 1,
      title: title.trim(),
      start_time: start,
      end_time: end,
      travel_minutes_before: travel.trim() === '' ? null : Number(travel),
      origin: 'user',
      notes: notes.trim(),
      place: nextPlace,
      costs,
    };
    const issue = onSubmit(activity);
    if (issue) {
      setError(issue);
      requestAnimationFrame(() => feedback.current?.focus());
    }
  }
  const fieldError = (id: string) =>
    errors[id] ? (
      <p className="field-error" id={`${id}-error`}>
        {errors[id]}
      </p>
    ) : null;
  const attrs = (id: string) => ({
    'aria-invalid': !!errors[id],
    'aria-describedby': errors[id] ? `${id}-error` : undefined,
  });
  return (
    <>
      <dialog
        ref={dialog}
        className="activity-dialog"
        aria-labelledby={heading}
        onCancel={(event) => {
          event.preventDefault();
          cancel();
        }}
      >
        <form className="activity-form" noValidate onSubmit={submit}>
          <header className="editor-dialog-heading">
            <h2 id={heading}>{initial ? 'Edit activity' : 'Add an activity'}</h2>
            <button
              className="text-button"
              type="button"
              onClick={cancel}
              aria-label="Close activity editor"
            >
              Close
            </button>
          </header>
          {error ? (
            <div className="form-error" role="alert" tabIndex={-1} ref={feedback}>
              <p>{error}</p>
              {Object.keys(errors).length ? (
                <ul className="error-links">
                  {Object.entries(errors).map(([id, issue]) => (
                    <li key={id}>
                      <a
                        href={`#${id}`}
                        onClick={(event) => {
                          event.preventDefault();
                          const field = document.getElementById(id);
                          const details = field?.closest('details');
                          if (details) details.open = true;
                          field?.focus();
                        }}
                      >
                        {issue}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="activity-title">Activity name</label>
            <input
              id="activity-title"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
              {...attrs('activity-title')}
              required
            />
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="activity-start">Start time</label>
              <input
                id="activity-start"
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                {...attrs('activity-start')}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="activity-end">End time</label>
              <input
                id="activity-end"
                type="time"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                {...attrs('activity-end')}
                required
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="activity-place">
              Place or area <span className="optional">optional</span>
            </label>
            <input
              id="activity-place"
              value={place}
              maxLength={150}
              onChange={(e) => setPlace(e.target.value)}
              {...attrs('activity-place')}
            />
            {fieldError('activity-place')}
          </div>
          <div className="field">
            <label htmlFor="activity-notes">
              Notes <span className="optional">optional</span>
            </label>
            <textarea
              id="activity-notes"
              rows={3}
              value={notes}
              maxLength={2000}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bookings, reminders or anything useful for the day"
            />
          </div>
          <section className="editor-costs">
            <h3>Estimates in {currency}</h3>
            <p className="field-hint">
              Leave a price blank if you don’t know it. Enter 0 only when it is free.
            </p>
            <div className="field">
              <label htmlFor="activity-category">Estimate includes</label>
              <select
                id="activity-category"
                value={kind}
                onChange={(e) => setKind(e.target.value as Kind)}
              >
                <option value="activity">Activity</option>
                <option value="food">Food</option>
                <option value="both">Activity and food</option>
              </select>
            </div>
            <div className="form-row">
              {kind !== 'food' ? (
                <div className="field">
                  <label htmlFor="activity-amount">Activity estimate</label>
                  <input
                    id="activity-amount"
                    inputMode={currency === 'JPY' ? 'numeric' : 'decimal'}
                    value={activityAmount}
                    onChange={(e) => setActivityAmount(e.target.value)}
                    maxLength={30}
                    {...attrs('activity-amount')}
                  />
                  {fieldError('activity-amount')}
                </div>
              ) : null}
              {kind !== 'activity' ? (
                <div className="field">
                  <label htmlFor="food-amount">Food estimate</label>
                  <input
                    id="food-amount"
                    inputMode={currency === 'JPY' ? 'numeric' : 'decimal'}
                    value={foodAmount}
                    onChange={(e) => setFoodAmount(e.target.value)}
                    maxLength={30}
                    {...attrs('food-amount')}
                  />
                  {fieldError('food-amount')}
                </div>
              ) : null}
            </div>
            <div className="form-row">
              <div className="field">
                <label htmlFor="travel-minutes">Travel time before this stop</label>
                <input
                  id="travel-minutes"
                  inputMode="numeric"
                  value={travel}
                  maxLength={4}
                  onChange={(e) => setTravel(e.target.value)}
                  {...attrs('travel-minutes')}
                />
                <p className="field-hint">Minutes. Leave blank if unknown.</p>
                {fieldError('travel-minutes')}
              </div>
              <div className="field">
                <label htmlFor="travel-amount">Incoming travel estimate</label>
                <input
                  id="travel-amount"
                  inputMode={currency === 'JPY' ? 'numeric' : 'decimal'}
                  value={travelCost}
                  maxLength={30}
                  onChange={(e) => setTravelCost(e.target.value)}
                  {...attrs('travel-amount')}
                />
                <p className="field-hint">Counted once, with this stop.</p>
                {fieldError('travel-amount')}
              </div>
            </div>
          </section>
          <details className="coordinate-fields">
            <summary>
              Add a map pin <span className="optional">optional</span>
            </summary>
            <p className="field-hint">
              If you have the coordinates, add both in decimal degrees. Otherwise the place name
              stays in your schedule without a map pin.
            </p>
            <div className="form-row">
              <div className="field">
                <label htmlFor="activity-latitude">Latitude</label>
                <input
                  id="activity-latitude"
                  inputMode="decimal"
                  value={latitude}
                  maxLength={20}
                  onChange={(e) => setLatitude(e.target.value)}
                  {...attrs('activity-latitude')}
                />
              </div>
              <div className="field">
                <label htmlFor="activity-longitude">Longitude</label>
                <input
                  id="activity-longitude"
                  inputMode="decimal"
                  value={longitude}
                  maxLength={20}
                  onChange={(e) => setLongitude(e.target.value)}
                  {...attrs('activity-latitude')}
                />
              </div>
            </div>
            {fieldError('activity-latitude')}
          </details>
          <div className="editor-dialog-actions">
            <button className="button secondary" type="button" onClick={cancel}>
              Cancel
            </button>
            <button className="button" type="submit">
              Apply changes
            </button>
          </div>
        </form>
      </dialog>
      <ConfirmDialog
        open={discard}
        title="Discard these edits?"
        confirmLabel="Discard edits"
        cancelLabel="Keep editing"
        destructive
        onCancel={() => setDiscard(false)}
        onConfirm={onCancel}
      >
        <p>These activity changes have not been applied to your itinerary.</p>
      </ConfirmDialog>
    </>
  );
}
