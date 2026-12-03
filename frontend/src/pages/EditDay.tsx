import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { ActivityForm } from '../planner/ActivityForm';
import { estimate, money, moveActivity, scheduleError, type Activity } from '../planner/model';

export function EditDay() {
  const { plan, setPlan } = usePlanner();
  const { dayNumber } = useParams();
  const [editor, setEditor] = useState<Activity | 'new' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const feedback = useRef<HTMLDivElement>(null);
  const index = Number(dayNumber) - 1;
  useEffect(() => {
    setEditor(null);
    setMessage('');
    setError('');
  }, [dayNumber]);
  if (!plan) return <Navigate to="/workspace" replace />;
  const day = Number.isInteger(index) ? plan.days[index] : undefined;
  if (!day) return <Navigate to="/itinerary" replace />;
  const total = estimate(day.activities);
  function apply(activities: Activity[], note: string): boolean {
    try {
      const issue = scheduleError(activities);
      if (issue) throw new Error(issue);
      const days = structuredClone(plan!.days);
      days[index].activities = activities.map((activity, i) => ({
        ...activity,
        sequence_no: i + 1,
      }));
      setPlan({ ...plan!, days });
      setError('');
      setMessage(note);
      return true;
    } catch (error) {
      setMessage('');
      setError(error instanceof Error ? error.message : 'Please check this edit.');
      requestAnimationFrame(() => feedback.current?.focus());
      return false;
    }
  }
  function replace(activity: Activity) {
    apply(
      day!.activities.map((item) =>
        item.activity_id === activity.activity_id
          ? {
              ...item,
              title: 'Coffee break',
              place_id: 8,
              place: { name: 'Coffee stop', latitude: 41.895, longitude: 12.475 },
              origin: 'user' as const,
              costs: item.costs.map((cost) =>
                cost.category === 'food'
                  ? { ...cost, estimated_amount: '4.00', estimate_source: 'Storyboard edit' }
                  : cost,
              ),
            }
          : item,
      ),
      'Gelato replaced with coffee. Your estimates have been updated.',
    );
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
      notes: 'Exterior visit only. Opening hours and actual access are unverified.',
      place: { name: 'Largo Argentina exterior', latitude: 41.8956, longitude: 12.4769 },
      costs: [
        { category: 'activity', estimated_amount: '0.00', estimate_source: 'Storyboard edit' },
        { category: 'local_travel', estimated_amount: '0.00', estimate_source: 'Storyboard edit' },
      ],
    };
    apply(
      [...day!.activities, activity].sort((a, b) => a.start_time.localeCompare(b.start_time)),
      'Free exterior visit added at 16:00.',
    );
  }
  return (
    <PlanLayout section="day">
      <div className="daily-title">
        <div>
          <p className="eyebrow">EDIT DAY {index + 1}</p>
          <h2>{day.day_title}</h2>
          <p data-testid="edit-day-total">
            {money(total.known, plan.details.currency_code)} known estimate
            {total.unknown ? ` · ${total.unknown} unknown costs` : ''}
          </p>
        </div>
        <Link className="button secondary" to={`/itinerary/day/${index + 1}`}>
          Done editing
        </Link>
      </div>
      <p className="edit-explainer">
        Changes update the open draft. Use Save trip when you want to keep them. Travel times and
        opening hours are sample information.
      </p>
      {error ? (
        <div tabIndex={-1} ref={feedback} className="form-error" role="alert">
          {error}
        </div>
      ) : null}
      {message ? (
        <p className="success-note" role="status">
          {message}
        </p>
      ) : null}
      <div className="edit-layout">
        <div>
          <ol className="edit-list">
            {day.activities.map((activity, i) => (
              <li key={activity.activity_id}>
                <div className="edit-stop-heading">
                  <span>
                    {activity.start_time} – {activity.end_time}
                  </span>
                  <h3>{activity.title}</h3>
                  <strong>
                    {money(estimate([activity]).known, plan.details.currency_code)}
                    {estimate([activity]).unknown ? ' + unknown' : ''}
                  </strong>
                </div>
                <div className="edit-actions">
                  <button
                    className="text-button"
                    onClick={() => setEditor(activity)}
                    aria-label={`Edit ${activity.title}`}
                  >
                    Edit
                  </button>
                  {activity.place_id === 3 ? (
                    <button className="text-button" onClick={() => replace(activity)}>
                      Replace with coffee
                    </button>
                  ) : null}
                  <button
                    className="text-button"
                    aria-label={`Move ${activity.title} earlier`}
                    disabled={i === 0}
                    onClick={() => {
                      try {
                        apply(
                          moveActivity(day, i, -1),
                          'Stops reordered. Times were adjusted using the sample travel durations.',
                        );
                      } catch (error) {
                        setError((error as Error).message);
                      }
                    }}
                  >
                    Move earlier
                  </button>
                  <button
                    className="text-button"
                    aria-label={`Move ${activity.title} later`}
                    disabled={i === day.activities.length - 1}
                    onClick={() => {
                      try {
                        apply(
                          moveActivity(day, i, 1),
                          'Stops reordered. Times were adjusted using the sample travel durations.',
                        );
                      } catch (error) {
                        setError((error as Error).message);
                      }
                    }}
                  >
                    Move later
                  </button>
                  <button
                    className="text-button remove-action"
                    aria-label={`Remove ${activity.title}`}
                    onClick={() => {
                      if (
                        apply(
                          day.activities.filter(
                            (item) => item.activity_id !== activity.activity_id,
                          ),
                          `${activity.title} removed from this day.`,
                        )
                      )
                        setEditor(null);
                    }}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <button className="button secondary" onClick={() => setEditor('new')}>
            Add an activity
          </button>
          {editor ? (
            <ActivityForm
              key={editor === 'new' ? 'new' : editor.activity_id}
              initial={editor === 'new' ? undefined : editor}
              onCancel={() => setEditor(null)}
              onSubmit={(activity) => {
                const next = [
                  ...day.activities.filter((item) => item.activity_id !== activity.activity_id),
                  activity,
                ].sort((a, b) => a.start_time.localeCompare(b.start_time));
                const accepted = apply(
                  next,
                  'Activity updated. The budget estimate has been recalculated.',
                );
                if (accepted) setEditor(null);
                return accepted;
              }}
            />
          ) : null}
        </div>
        <aside className="edit-note">
          <p className="eyebrow">THE STORYBOARD EXAMPLE</p>
          <h2>
            A small change, <br />a little more room.
          </h2>
          <p>
            On Day 1, swap the EUR 7 gelato break for EUR 4 coffee. Add the free exterior visit,
            then remove the evening walk.
          </p>
          <p>The original EUR 165 trip becomes EUR 162, leaving EUR 38 from the EUR 200 budget.</p>
          {index === 0 ? (
            <button
              className="button secondary"
              disabled={day.activities.some((activity) => activity.activity_id === '1005')}
              onClick={addExample}
            >
              {day.activities.some((activity) => activity.activity_id === '1005')
                ? 'Exterior visit added'
                : 'Add Largo Argentina exterior'}
            </button>
          ) : (
            <Link className="text-link" to="/itinerary/day/1/edit">
              Edit Day 1 →
            </Link>
          )}
        </aside>
      </div>
    </PlanLayout>
  );
}
