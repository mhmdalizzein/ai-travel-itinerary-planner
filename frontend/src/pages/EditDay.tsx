import { useUnsavedForm } from '../components/UnsavedForms';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { DayNavigation } from '../planner/DayNavigation';
import { ActivityForm } from '../planner/ActivityForm';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  estimate,
  isSample,
  money,
  moveActivity,
  scheduleError,
  type Activity,
  type PlanDay,
} from '../planner/model';
import { dateLabel } from '../trips';
export function EditDay() {
  const { dayNumber } = useParams();
  const { plan } = usePlanner();
  return <DayEditor key={`${plan?.id}:${dayNumber}`} dayNumber={dayNumber} />;
}
function DayEditor({ dayNumber }: { dayNumber?: string }) {
  const { plan, setPlan } = usePlanner();
  const [editor, setEditor] = useState<Activity | 'new' | null>(null);
  const [message, setMessage] = useState(''),
    [error, setError] = useState('');
  const [removing, setRemoving] = useState<Activity | null>(null);
  const [undo, setUndo] = useState<PlanDay | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const feedback = useRef<HTMLDivElement>(null),
    addButton = useRef<HTMLButtonElement>(null);
  useUnsavedForm(renaming && name !== (plan?.days[Number(dayNumber) - 1]?.day_title ?? ''));
  if (!plan) return <EmptyPlan />;
  const index = Number(dayNumber) - 1,
    day = Number.isInteger(index) ? plan.days[index] : undefined;
  if (!day)
    return (
      <PlanLayout section="day">
        <div className="empty-state">
          <h2>Day not found</h2>
          <Link className="text-link" to="/itinerary">
            Back to overview
          </Link>
        </div>
      </PlanLayout>
    );
  const total = estimate(day.activities),
    currency = plan.details.currency_code;
  function fail(issue: string) {
    setError(issue);
    setMessage('');
    requestAnimationFrame(() => feedback.current?.focus());
  }
  function apply(activities: Activity[], note: string): string | null {
    try {
      const issue = scheduleError(activities);
      if (issue) return issue;
      if (activities.length > 100) return 'Keep each day within 100 stops.';
      const days = structuredClone(plan!.days);
      setUndo(structuredClone(day!));
      days[index].activities = activities.map((activity, i) => ({
        ...activity,
        sequence_no: i + 1,
      }));
      setPlan({ ...plan!, days });
      setError('');
      setMessage(note);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : 'Check the activity details.';
    }
  }
  function quickCoffee(activity: Activity) {
    const issue = apply(
      day!.activities.map((a) =>
        a.activity_id === activity.activity_id
          ? {
              ...a,
              title: 'Coffee break',
              place_id: 8,
              place: { name: 'Coffee stop', latitude: 41.895, longitude: 12.475 },
              origin: 'user' as const,
              costs: a.costs.map((c) =>
                c.category === 'food'
                  ? { ...c, estimated_amount: '4.00', estimate_source: 'Example estimate' }
                  : c,
              ),
            }
          : a,
      ),
      'Coffee break added in place of gelato.',
    );
    if (issue) fail(issue);
  }
  function addExample() {
    const activity: Activity = {
      activity_id: '1005',
      place_id: 7,
      sequence_no: 1,
      title: 'Largo Argentina exterior visit',
      start_time: '16:00',
      end_time: '16:30',
      travel_minutes_before: 10,
      origin: 'user',
      notes: 'Exterior visit. Check current access before travelling.',
      place: { name: 'Largo Argentina exterior', latitude: 41.8956, longitude: 12.4769 },
      costs: [
        { category: 'activity', estimated_amount: '0.00', estimate_source: 'Example estimate' },
        { category: 'local_travel', estimated_amount: '0.00', estimate_source: 'Example estimate' },
      ],
    };
    const issue = apply(
      [...day!.activities, activity].sort((a, b) => a.start_time.localeCompare(b.start_time)),
      'Exterior visit added at 16:00.',
    );
    if (issue) fail(issue);
  }
  function closeEditor() {
    const id = editor !== 'new' ? editor?.activity_id : null;
    setEditor(null);
    requestAnimationFrame(() =>
      id ? document.getElementById(`edit-${id}`)?.focus() : addButton.current?.focus(),
    );
  }
  return (
    <PlanLayout section="day">
      <DayNavigation plan={plan} editing />
      <div className="daily-title">
        <div>
          <p className="section-kicker">
            Edit day {index + 1} · {dateLabel(day.day_date)}
          </p>
          <h2>{day.day_title}</h2>
          <p data-testid="edit-day-total">
            {money(total.known, currency)}
            {total.unknown ? ` + ${total.unknown} unknown estimates` : ' estimated'}
          </p>
        </div>
        <Link className="button secondary" to={`/itinerary/day/${index + 1}`}>
          Done editing
        </Link>
      </div>
      <div className="edit-toolbar">
        <p>
          Changes update your working copy. Save the trip to update the itinerary in your account.
        </p>
        <button
          className="text-button"
          onClick={() => {
            setName(day.day_title);
            setRenaming(true);
          }}
        >
          Rename day
        </button>
      </div>
      {renaming ? (
        <form
          className="rename-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || name.trim().length > 120) {
              fail('Use a day name of 1–120 characters.');
              return;
            }
            const days = structuredClone(plan.days);
            setUndo(structuredClone(day));
            days[index].day_title = name.trim();
            setPlan({ ...plan, days });
            setRenaming(false);
            setMessage('Day renamed.');
          }}
        >
          <div className="field">
            <label htmlFor="day-name">Day name</label>
            <input
              id="day-name"
              autoFocus
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="action-row">
            <button className="button" type="submit">
              Update day name
            </button>
            <button className="button secondary" type="button" onClick={() => setRenaming(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      {error ? (
        <div className="form-error" role="alert" tabIndex={-1} ref={feedback}>
          {error}
        </div>
      ) : null}
      {message ? (
        <div className="success-note">
          <p role="status">{message}</p>
          {undo ? (
            <button
              className="text-button"
              onClick={() => {
                const days = structuredClone(plan.days);
                days[index] = undo;
                setPlan({ ...plan, days });
                setUndo(null);
                setMessage('Change undone.');
                setError('');
              }}
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="edit-layout">
        <div>
          <ol className="edit-list">
            {day.activities.map((activity, i) => {
              const cost = estimate([activity]);
              return (
                <li key={activity.activity_id}>
                  <div className="edit-stop-heading">
                    <span className="edit-stop-number">{i + 1}</span>
                    <div>
                      <span className="stop-time">
                        {activity.start_time}–{activity.end_time}
                      </span>
                      <h3>{activity.title}</h3>
                      {activity.place ? <p>{activity.place.name}</p> : null}
                    </div>
                    <strong>
                      {money(cost.known, currency)}
                      {cost.unknown ? ' + unknown' : ''}
                    </strong>
                  </div>
                  <div className="edit-actions">
                    <button
                      id={`edit-${activity.activity_id}`}
                      className="text-button"
                      aria-label={`Edit ${activity.title}`}
                      onClick={() => setEditor(activity)}
                    >
                      Edit
                    </button>
                    {isSample(plan) && activity.place_id === 3 ? (
                      <button className="text-button" onClick={() => quickCoffee(activity)}>
                        Replace with coffee
                      </button>
                    ) : null}
                    <div className="reorder-buttons">
                      <button
                        className="text-button"
                        disabled={i === 0}
                        aria-label={`Move ${activity.title} earlier`}
                        onClick={() => {
                          try {
                            const issue = apply(
                              moveActivity(day, i, -1),
                              'Stops reordered. Times have been adjusted.',
                            );
                            if (issue) fail(issue);
                          } catch (e) {
                            fail(e instanceof Error ? e.message : 'This stop could not move.');
                          }
                        }}
                      >
                        ↑ Earlier
                      </button>
                      <button
                        className="text-button"
                        disabled={i === day.activities.length - 1}
                        aria-label={`Move ${activity.title} later`}
                        onClick={() => {
                          try {
                            const issue = apply(
                              moveActivity(day, i, 1),
                              'Stops reordered. Times have been adjusted.',
                            );
                            if (issue) fail(issue);
                          } catch (e) {
                            fail(e instanceof Error ? e.message : 'This stop could not move.');
                          }
                        }}
                      >
                        ↓ Later
                      </button>
                    </div>
                    <button
                      className="text-button remove-action"
                      aria-label={`Remove ${activity.title}`}
                      onClick={() => {
                        if (day.activities.length === 1)
                          fail(
                            'Keep at least one activity in each day. You can edit this stop or add another before removing it.',
                          );
                        else setRemoving(activity);
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          {!day.activities.length ? (
            <div className="empty-day">
              <h3>Add the first activity</h3>
              <p>Start with a place to visit or a meal. You can add the rest later.</p>
            </div>
          ) : null}
          <button className="button" ref={addButton} onClick={() => setEditor('new')}>
            Add an activity
          </button>
        </div>
        <aside className="edit-day-summary">
          <h3>Day summary</h3>
          <dl>
            <div>
              <dt>Stops</dt>
              <dd>{day.activities.length}</dd>
            </div>
            <div>
              <dt>Known costs</dt>
              <dd>{money(total.known, currency)}</dd>
            </div>
            <div>
              <dt>Missing estimates</dt>
              <dd>{total.unknown}</dd>
            </div>
          </dl>
          <p>
            Times must not overlap. Reordering keeps each stop’s duration and uses the travel times
            you have entered.
          </p>
          {isSample(plan) && index === 0 ? (
            <div className="suggested-stop">
              <h4>Another stop for this day</h4>
              <p>
                Largo Argentina exterior
                <br />
                16:00–16:30 · Free exterior visit
              </p>
              <button
                className="text-link"
                disabled={day.activities.some((a) => a.activity_id === '1005')}
                onClick={addExample}
              >
                {day.activities.some((a) => a.activity_id === '1005')
                  ? 'Exterior visit added'
                  : 'Add Largo Argentina exterior'}
              </button>
            </div>
          ) : null}
        </aside>
      </div>
      {editor ? (
        <ActivityForm
          key={editor === 'new' ? 'new' : editor.activity_id}
          initial={editor === 'new' ? undefined : editor}
          currency={currency}
          onCancel={closeEditor}
          onSubmit={(activity) => {
            const next = [
              ...day.activities.filter((a) => a.activity_id !== activity.activity_id),
              activity,
            ].sort((a, b) => a.start_time.localeCompare(b.start_time));
            const issue = apply(
              next,
              editor === 'new'
                ? 'Activity added. Estimates updated.'
                : 'Activity updated. Estimates updated.',
            );
            if (!issue) closeEditor();
            return issue;
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        title={`Remove ${removing?.title ?? 'activity'}?`}
        confirmLabel="Remove activity"
        destructive
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          const issue = apply(
            day.activities.filter((a) => a.activity_id !== removing.activity_id),
            `${removing.title} removed.`,
          );
          setRemoving(null);
          if (issue) fail(issue);
        }}
      >
        <p>
          This removes the stop from this day and updates its costs. You can undo the change
          afterwards.
        </p>
      </ConfirmDialog>
    </PlanLayout>
  );
}
