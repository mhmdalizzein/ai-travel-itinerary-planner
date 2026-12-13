import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { isPlan } from '../planner/storage';
import type { Plan } from '../planner/model';
import { PlanningChoices } from '../components/PlanningChoices';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TripOutline } from '../components/TripOutline';
import { detailsInput, romeDetails } from '../demo/rome';
import catalog from '../demo/catalog.json';
import {
  cityLabel,
  dateLabel,
  dayCount,
  normalizeBudget,
  validateTrip,
  type TripInput,
} from '../trips';
import { destinationPhoto } from '../data/destinations';

const categories = ['Destination', 'Budget & interests', 'Your days', 'Things to skip', 'Review'];
const headings = [
  'Where and when?',
  'What would you like to experience?',
  'How should your days feel?',
  'Anything you want to avoid?',
  'Ready to preview your trip?',
];
const descriptions = [
  'Choose one city and the dates you’ll be there.',
  'Set an activity budget and choose what you enjoy.',
  'Pick a pace, a starting time and a comfortable amount of walking.',
  'Leave out places or categories that don’t interest you.',
  'Check your answers. Your daily schedule and map will open as soon as the itinerary is ready.',
];

export function GuidedPlanner() {
  const { input, update, preferences, setPreferences, review, bindPlan, reset } = useTripDraft();
  const { plan, setPlan, hasChanges } = usePlanner();
  const { post } = useAuth();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const destinationChoice = query.get('destination');
  useEffect(() => {
    if (!destinationChoice) return;
    if (catalog.destinations.some((c) => String(c.destination_id) === destinationChoice))
      update({ destination_id: destinationChoice });
    navigate('/plan', { replace: true });
  }, [destinationChoice, navigate, update]);
  const initial = Object.keys(validateTrip(input, catalog)).length ? 0 : 4;
  const [step, setStep] = useState(initial);
  const [visited, setVisited] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [clear, setClear] = useState(false);
  const [example, setExample] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(plan);
  latest.current = plan;
  const inFlight = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      title.current?.focus({ preventScroll: true });
      title.current?.closest('.question-card')?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);
  const city = catalog.destinations.find((c) => String(c.destination_id) === input.destination_id);
  const interests = catalog.interests.filter((i) => input.interest_ids.includes(i.interest_id));
  function change<K extends keyof TripInput>(name: K, value: TripInput[K]) {
    update({ [name]: value });
    setMessage('');
    setErrors((previous) => {
      const next = { ...previous };
      delete next[name];
      return next;
    });
  }
  function go(next: number) {
    setStep(next);
    setVisited((v) => Math.max(v, next));
    setMessage('');
    setErrors({});
  }
  function next() {
    const invalid = validateTrip(input, catalog);
    const fields =
      step === 0
        ? ['destination_id', 'start_date', 'end_date']
        : step === 1
          ? ['budget_amount', 'currency_code', 'interest_ids']
          : [];
    const relevant = Object.fromEntries(
      Object.entries(invalid).filter(([key]) => fields.includes(key)),
    );
    setErrors(relevant);
    if (Object.keys(relevant).length) {
      setMessage('Check the highlighted answers before continuing.');
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    go(step + 1);
  }
  function useExample() {
    update(detailsInput(romeDetails()));
    setPreferences({
      focus: ['History', 'Food', 'Walking'],
      pace: 2,
      start: '09:30',
      walking: 'walk',
      avoid: [],
      exclude: '',
    });
    setExample(false);
    go(4);
  }
  async function build() {
    if (inFlight.current) return;
    const invalid = validateTrip(input, catalog);
    if (Object.keys(invalid).length) {
      go(invalid.destination_id || invalid.start_date || invalid.end_date ? 0 : 1);
      setErrors(invalid);
      setMessage('Check your answers before building.');
      return;
    }
    const details = {
      destination: city!,
      start_date: input.start_date,
      end_date: input.end_date,
      day_count: dayCount(input.start_date, input.end_date)!,
      budget_amount: normalizeBudget(input.budget_amount)!,
      currency_code: input.currency_code,
      interests,
      traveler_count: 1 as const,
    };
    inFlight.current = true;
    setBusy(true);
    setConfirm(false);
    setMessage('');
    const abort = new AbortController();
    controller.current = abort;
    const before = latest.current;
    try {
      const response = await post<{ plan: Plan }>(
        '/planning/preview',
        {
          details: {
            destination_id: city!.destination_id,
            start_date: input.start_date,
            end_date: input.end_date,
            budget_amount: details.budget_amount,
            currency_code: input.currency_code,
            interest_ids: input.interest_ids,
          },
          preferences: { ...preferences, focus: interests.map((i) => i.name) },
        },
        abort.signal,
      );
      if (abort.signal.aborted) return;
      if (!isPlan(response.plan))
        throw new Error('We couldn’t validate this itinerary. Your current trip is unchanged.');
      if (latest.current !== before)
        throw new Error('Your open trip changed while this was building. Try again.');
      review(details);
      setPreferences({ ...preferences, focus: interests.map((i) => i.name) });
      setPlan(response.plan);
      bindPlan(response.plan.id);
      navigate('/itinerary#trip-preview');
    } catch (error) {
      if (!abort.signal.aborted) {
        setMessage(
          error instanceof Error ? error.message : 'Building failed. Your answers are still here.',
        );
        requestAnimationFrame(() => feedback.current?.focus());
      }
    } finally {
      inFlight.current = false;
      if (!abort.signal.aborted) setBusy(false);
    }
  }
  const fieldError = (name: string) =>
    errors[name] ? (
      <p className="field-error" id={`${name}-error`}>
        {errors[name]}
      </p>
    ) : null;
  const rows = [
    ['Destination', city ? cityLabel(city) : 'Choose a city', 0],
    [
      'Dates',
      dayCount(input.start_date, input.end_date) !== null
        ? `${dateLabel(input.start_date)} — ${dateLabel(input.end_date)} · ${dayCount(input.start_date, input.end_date)} days`
        : 'Choose valid dates',
      0,
    ],
    [
      'Activity budget',
      `${input.currency_code} ${normalizeBudget(input.budget_amount) ?? input.budget_amount}`,
      1,
    ],
    ['Interests', interests.map((i) => i.name).join(', ') || 'Choose your interests', 1],
    [
      'Daily style',
      `${preferences.pace} main activities · start ${preferences.start} · ${preferences.walking === 'short' ? 'shorter walks' : 'explore on foot'}`,
      2,
    ],
    [
      'Leave out',
      [...preferences.avoid, preferences.exclude].filter(Boolean).join(', ') || 'No exclusions',
      3,
    ],
  ] as const;
  return (
    <section className="guided-planner" aria-label="Guided trip planner" data-step={step}>
      <div className="guided-page-title">
        <div>
          <p className="section-kicker">Plan a trip</p>
          <h1>Plan your trip</h1>
          <p>A few choices, then a complete day-by-day preview.</p>
        </div>
        <button
          type="button"
          className="text-button"
          onClick={() =>
            input.destination_id || input.budget_amount ? setExample(true) : useExample()
          }
        >
          Use the Rome example
        </button>
      </div>
      <ol className="wizard-progress" aria-label="Planning progress">
        {categories.map((category, index) => (
          <li key={category}>
            <button
              type="button"
              aria-label={`Step ${index + 1}: ${category}`}
              aria-current={step === index ? 'step' : undefined}
              disabled={busy || index > visited}
              onClick={() => go(index)}
            >
              <span>{index < step ? '✓' : index + 1}</span>
              <span className="progress-category">{category}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="guided-grid">
        <div className="question-card">
          <div className="question-card-heading">
            <p className="section-kicker">
              Step {step + 1} of {categories.length}
            </p>
            <h2 ref={title} tabIndex={-1}>
              {headings[step]}
            </h2>
            <p>{descriptions[step]}</p>
          </div>
          {message ? (
            <div role="alert" tabIndex={-1} ref={feedback} className="form-error">
              {message}
              {Object.keys(errors).length ? (
                <ul>
                  {Object.entries(errors).map(([name, error]) => (
                    <li key={name}>
                      <a
                        href={`#${name}`}
                        onClick={(event) => {
                          event.preventDefault();
                          document.getElementById(name)?.focus();
                        }}
                      >
                        {error}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <form
            noValidate
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              if (step < 4) next();
              else if (plan && hasChanges) setConfirm(true);
              else void build();
            }}
          >
            <fieldset disabled={busy}>
              {step === 0 ? (
                <div className="wizard-fields">
                  <div className="field">
                    <label htmlFor="destination_id">Destination city</label>
                    <select
                      id="destination_id"
                      value={input.destination_id}
                      aria-invalid={!!errors.destination_id}
                      aria-describedby={errors.destination_id ? 'destination_id-error' : undefined}
                      onChange={(e) => change('destination_id', e.target.value)}
                    >
                      <option value="">Choose a city</option>
                      {catalog.destinations.map((c) => (
                        <option key={c.destination_id} value={c.destination_id}>
                          {cityLabel(c)}
                        </option>
                      ))}
                    </select>
                    {fieldError('destination_id')}
                  </div>
                  <div className="form-row">
                    {(['start_date', 'end_date'] as const).map((name) => (
                      <div className="field" key={name}>
                        <label htmlFor={name}>
                          {name === 'start_date' ? 'Start date' : 'End date'}
                        </label>
                        <input
                          type="date"
                          id={name}
                          min={
                            name === 'end_date' ? input.start_date || '1000-01-01' : '1000-01-01'
                          }
                          max="9999-12-31"
                          value={input[name]}
                          aria-invalid={!!errors[name]}
                          aria-describedby={errors[name] ? `${name}-error` : undefined}
                          onChange={(e) => change(name, e.target.value)}
                        />
                        {fieldError(name)}
                      </div>
                    ))}
                  </div>
                  <p className="field-hint">
                    One city, from 1 to 30 days. We count both your arrival and departure day.
                  </p>
                </div>
              ) : null}
              {step === 1 ? (
                <div className="wizard-fields">
                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="budget_amount">Total trip budget</label>
                      <input
                        id="budget_amount"
                        inputMode="decimal"
                        value={input.budget_amount}
                        placeholder="200.00"
                        maxLength={30}
                        onChange={(e) => change('budget_amount', e.target.value)}
                        aria-invalid={!!errors.budget_amount}
                        aria-describedby={errors.budget_amount ? 'budget_amount-error' : undefined}
                      />
                      {fieldError('budget_amount')}
                    </div>
                    <div className="field">
                      <label htmlFor="currency_code">Currency</label>
                      <select
                        id="currency_code"
                        value={input.currency_code}
                        onChange={(e) => change('currency_code', e.target.value)}
                      >
                        {catalog.currencies.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} — {c.name}
                          </option>
                        ))}
                      </select>
                      {fieldError('currency_code')}
                    </div>
                  </div>
                  <p className="field-hint">
                    For activities, food and local travel. Flights and accommodation are separate.
                    Changing currency does not convert amounts.
                  </p>
                  <fieldset
                    id="interest_ids"
                    tabIndex={-1}
                    className="wizard-interests"
                    aria-describedby={errors.interest_ids ? 'interest_ids-error' : undefined}
                  >
                    <legend>Your interests</legend>
                    <p>Choose at least one. A mix is welcome.</p>
                    <div className="interest-options">
                      {catalog.interests.map((i) => (
                        <label className="interest-option" key={i.interest_id}>
                          <input
                            type="checkbox"
                            checked={input.interest_ids.includes(i.interest_id)}
                            onChange={(e) =>
                              change(
                                'interest_ids',
                                e.target.checked
                                  ? [...input.interest_ids, i.interest_id]
                                  : input.interest_ids.filter((id) => id !== i.interest_id),
                              )
                            }
                          />
                          <span>{i.name}</span>
                        </label>
                      ))}
                    </div>
                    {fieldError('interest_ids')}
                  </fieldset>
                </div>
              ) : null}
              {step === 2 || step === 3 ? (
                <PlanningChoices
                  prefs={preferences}
                  setPrefs={setPreferences}
                  category={step === 2 ? 'style' : 'exclusions'}
                />
              ) : null}
              {step === 4 ? (
                <>
                  <div className="wizard-review-photo">
                    {city ? (
                      <img
                        src={destinationPhoto(city.destination_id)}
                        alt={cityLabel(city)}
                        width="960"
                        height="653"
                      />
                    ) : null}
                    <div>
                      <strong>{city?.city_name}</strong>
                      <p>{dayCount(input.start_date, input.end_date)} days, at your pace</p>
                    </div>
                  </div>
                  <table className="answers-table">
                    <caption className="visually-hidden">Your planning answers</caption>
                    <tbody>
                      {rows.map(([label, value, index]) => (
                        <tr key={label}>
                          <th scope="row">{label}</th>
                          <td>{value}</td>
                          <td>
                            <button
                              type="button"
                              className="text-button"
                              aria-label={`Change ${label.toLowerCase()}`}
                              onClick={() => go(index)}
                            >
                              Change
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="preview-boundary">
                    Catalog preview: up to three suggested days per city. Additional days stay open.
                    Current hours and missing prices need confirmation.
                  </p>
                </>
              ) : null}
              <div className="wizard-actions">
                {step > 0 ? (
                  <button className="button secondary" type="button" onClick={() => go(step - 1)}>
                    Back
                  </button>
                ) : (
                  <Link className="text-link" to="/">
                    Back to destinations
                  </Link>
                )}
                <button className="button" type="submit">
                  {busy
                    ? 'Building your preview…'
                    : step === 4
                      ? 'Build itinerary'
                      : `Next: ${categories[step + 1]}`}{' '}
                  <span aria-hidden="true">→</span>
                </button>
              </div>
              {busy ? (
                <p role="status">
                  Arranging nearby stops. Your itinerary preview will open automatically.
                </p>
              ) : null}
            </fieldset>
          </form>
        </div>
        <aside className="wizard-outline">
          <TripOutline input={input} catalog={catalog} />
          <details className="advanced-planning">
            <summary>Advanced tools</summary>
            <p>Use the manual field layout for detailed outline review.</p>
            <Link className="text-link" to="/trips/new">
              Open all trip fields
            </Link>
          </details>
          <button
            className="text-button"
            type="button"
            disabled={busy}
            onClick={() => setClear(true)}
          >
            Clear details
          </button>
        </aside>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Replace the open itinerary?"
        confirmLabel="Build itinerary"
        cancelLabel="Keep editing"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void build()}
      >
        <p>Your unsaved open itinerary will be replaced. Saved account trips stay as they are.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={clear}
        title="Clear these answers?"
        confirmLabel="Clear details"
        cancelLabel="Keep answers"
        onCancel={() => setClear(false)}
        onConfirm={() => {
          reset();
          go(0);
          setClear(false);
        }}
      >
        <p>This clears the questionnaire. Your open itinerary and saved trips stay as they are.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={example}
        title="Use the Rome example?"
        confirmLabel="Use example answers"
        cancelLabel="Keep my answers"
        onCancel={() => setExample(false)}
        onConfirm={useExample}
      >
        <p>
          Your questionnaire answers will be replaced with an editable three-day example. Your open
          itinerary stays unchanged.
        </p>
      </ConfirmDialog>
    </section>
  );
}
