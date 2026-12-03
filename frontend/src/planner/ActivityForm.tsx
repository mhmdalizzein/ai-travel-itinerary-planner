import { useState, type FormEvent } from 'react';
import { normalizeBudget } from '../trips';
import type { Activity, Category } from './model';
import { minutes } from './model';

export function ActivityForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Activity;
  onSubmit: (activity: Activity) => boolean;
  onCancel: () => void;
}) {
  const base = initial?.costs.find((cost) => cost.category !== 'local_travel');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [start, setStart] = useState(initial?.start_time ?? '16:00');
  const [end, setEnd] = useState(initial?.end_time ?? '16:30');
  const [category, setCategory] = useState<Category>(base?.category ?? 'activity');
  const [amount, setAmount] = useState(base?.estimated_amount ?? (initial ? '' : '0'));
  const [travelCost, setTravelCost] = useState(
    initial?.costs.find((cost) => cost.category === 'local_travel')?.estimated_amount ??
      (initial ? '' : '0'),
  );
  const [travel, setTravel] = useState(
    initial?.travel_minutes_before === null ? '' : String(initial?.travel_minutes_before ?? 10),
  );
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      if (!title.trim() || title.trim().length > 150)
        throw new Error('Give the stop a name using 1–150 characters.');
      if (minutes(end) <= minutes(start))
        throw new Error('Choose an end time after the start time.');
      if (amount.trim() && normalizeBudget(amount) === null)
        throw new Error('Enter a valid activity estimate, or leave it blank if unknown.');
      if (travelCost.trim() && normalizeBudget(travelCost) === null)
        throw new Error('Enter a valid travel estimate, or leave it blank if unknown.');
      if (travel !== '' && (!/^\d+$/.test(travel) || Number(travel) > 1440))
        throw new Error(
          'Travel time must be a whole number from 0 to 1,440 minutes, or blank if unknown.',
        );
      const activity: Activity = {
        activity_id: initial?.activity_id ?? `custom-${crypto.randomUUID()}`,
        place_id: initial?.place_id ?? null,
        sequence_no: initial?.sequence_no ?? 1,
        title: title.trim(),
        start_time: start,
        end_time: end,
        travel_minutes_before: travel === '' ? null : Number(travel),
        origin: 'user',
        notes: initial?.notes ?? 'Custom stop. Location and opening hours have not been verified.',
        place: initial?.place ?? null,
        costs: [
          {
            category,
            estimated_amount: amount.trim() ? normalizeBudget(amount) : null,
            estimate_source: 'User demo estimate',
          },
          {
            category: 'local_travel',
            estimated_amount: travelCost.trim() ? normalizeBudget(travelCost) : null,
            estimate_source: 'User demo estimate',
          },
        ],
      };
      if (onSubmit(activity)) setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please check these details.');
    }
  }
  return (
    <form className="activity-form" onSubmit={submit} noValidate>
      <h3>{initial ? 'Edit this stop' : 'Add a stop'}</h3>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="field">
        <label htmlFor="activity-title">Activity name</label>
        <input
          id="activity-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={150}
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
            onChange={(event) => setStart(event.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="activity-end">End time</label>
          <input
            id="activity-end"
            type="time"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
            required
          />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="activity-category">Cost category</label>
          <select
            id="activity-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as Category)}
          >
            <option value="activity">Activities</option>
            <option value="food">Food</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="activity-amount">Activity or food estimate</label>
          <input
            id="activity-amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            maxLength={30}
          />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="travel-minutes">Travel time before this stop</label>
          <input
            id="travel-minutes"
            inputMode="numeric"
            value={travel}
            onChange={(event) => setTravel(event.target.value)}
            maxLength={4}
          />
          <p className="field-hint">Minutes. Leave blank if unknown.</p>
        </div>
        <div className="field">
          <label htmlFor="travel-amount">Incoming travel estimate</label>
          <input
            id="travel-amount"
            inputMode="decimal"
            value={travelCost}
            onChange={(event) => setTravelCost(event.target.value)}
            maxLength={30}
          />
          <p className="field-hint">Included once, with this stop.</p>
        </div>
      </div>
      <p className="field-hint">
        A blank estimate stays unknown. Enter 0 only when the component is free. Amounts use the
        trip currency.
      </p>
      <div className="action-row">
        <button className="button" type="submit">
          Apply changes
        </button>
        <button className="button secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
