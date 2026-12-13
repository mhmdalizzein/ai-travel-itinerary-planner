import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { PlanningChoices } from '../components/PlanningChoices';
import { usePlanner } from '../planner/context';
import type { Plan } from '../planner/model';
import { isPlan } from '../planner/storage';
import type { ReviewedTrip } from '../trips';
import { ApiError } from '../api';
import bundledCatalog from '../demo/catalog.json';
import { useAuth } from '../auth';
import { Arrow } from '../components/Arrow';
import { detailsInput, romeDetails } from '../demo/rome';
import { useTripDraft } from '../trip-draft';
import { TripOutline } from '../components/TripOutline';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { tripSearchFromState } from '../trip-search';
import { parseDate, normalizeBudget } from '../trips';
import { cityLabel, dayCount, validateTrip, type Catalog, type TripInput } from '../trips';

export function TripDetails() {
  const { plan, setPlan, hasChanges } = usePlanner();
  const [pendingPlan, setPendingPlan] = useState<ReviewedTrip | null>(null);
  const { user, refresh, post } = useAuth();
  const generation = useRef<AbortController | null>(null);
  const currentPlan = useRef(plan);
  currentPlan.current = plan;
  useEffect(() => () => generation.current?.abort(), []);
  const { input, update, review, reset, bindPlan, preferences, setPreferences } = useTripDraft();
  const [catalog, setCatalog] = useState<Catalog | null>(bundledCatalog);
  const [loadError, setLoadError] = useState('');
  const [catalogStale, setCatalogStale] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmExample, setConfirmExample] = useState(false);
  const [notice, setNotice] = useState('');
  const exampleButton = useRef<HTMLButtonElement>(null);
  const keepMyDetails = useRef<HTMLButtonElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const location = useLocation();
  const [pendingSearch, setPendingSearch] = useState(() => tripSearchFromState(location.state));
  const [confirmSearch, setConfirmSearch] = useState(false);
  const searchHandled = useRef(false);
  const edit = query.get('edit');
  const destinationChoice = query.get('destination');
  useEffect(() => {
    if (!destinationChoice || !catalog) return;
    if (catalog.destinations.some((city) => String(city.destination_id) === destinationChoice)) {
      update({ destination_id: destinationChoice });
    }
    const remaining = new URLSearchParams(location.search);
    remaining.delete('destination');
    navigate(`${location.pathname}${remaining.size ? `?${remaining}` : ''}`, { replace: true });
  }, [destinationChoice, catalog, update, navigate, location.pathname, location.search]);
  const draftRef = useRef({ input, update });
  draftRef.current = { input, update };
  useEffect(() => {
    if (!pendingSearch || searchHandled.current) return;
    searchHandled.current = true;
    const current = draftRef.current.input;
    const matches =
      current.destination_id === pendingSearch.destination_id &&
      current.start_date === pendingSearch.start_date &&
      current.end_date === pendingSearch.end_date;
    if (!matches) {
      const hasDetails = !!(
        current.destination_id ||
        current.start_date ||
        current.end_date ||
        current.budget_amount ||
        current.interest_ids.length
      );
      if (hasDetails) setConfirmSearch(true);
      else {
        draftRef.current.update(pendingSearch);
        setPendingSearch(null);
      }
    } else setPendingSearch(null);
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [user?.user_id, pendingSearch, navigate, location.pathname, location.search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    Promise.resolve(bundledCatalog as Catalog)
      .then((next) => {
        if (controller.signal.aborted) return;
        // Reconcile reference IDs only after a usable catalog arrives. An empty
        // or failed catalog must not erase the traveler's existing selections.
        if (next.destinations.length && next.interests.length) {
          const current = draftRef.current.input;
          const patch: Partial<TripInput> = {};
          const changedFields: Record<string, string> = {};
          if (
            current.destination_id &&
            !next.destinations.some(
              (city) => String(city.destination_id) === current.destination_id,
            )
          ) {
            patch.destination_id = '';
            changedFields.destination_id = 'This city is no longer available. Choose another city.';
          }
          const remaining = current.interest_ids.filter((id) =>
            next.interests.some((interest) => interest.interest_id === id),
          );
          if (remaining.length !== current.interest_ids.length) {
            patch.interest_ids = remaining;
            changedFields.interest_ids =
              'Some interests are no longer available. Check the remaining choices.';
          }
          if (Object.keys(patch).length) {
            draftRef.current.update(patch);
            setErrors((errors) => ({ ...errors, ...changedFields }));
            setMessage('The available options changed. Please check your city and interests.');
            requestAnimationFrame(() => feedback.current?.focus());
          }
        }
        setCatalog(next);
        setCatalogStale(false);
      })
      .catch(async (error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) await refresh();
        else
          setLoadError(
            error instanceof Error
              ? error.message
              : 'We couldn’t load the cities. Please try again.',
          );
      });
    return () => controller.abort();
  }, [user?.user_id, attempt, refresh]);
  useEffect(() => {
    if (confirmClear) keepEditing.current?.focus();
  }, [confirmClear]);
  useEffect(() => {
    if (confirmExample) keepMyDetails.current?.focus();
  }, [confirmExample]);
  useEffect(() => {
    if (!catalog?.destinations.length || !catalog.interests.length) return;
    const fields: Record<string, string> = {
      destination: 'destination_id',
      dates: 'start_date',
      budget: 'budget_amount',
      interests: 'interest_ids',
    };
    const field = edit ? fields[edit] : undefined;
    if (!field) return;
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(field);
      element?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [catalog, edit]);

  const days = dayCount(input.start_date, input.end_date);
  const currency = catalog?.currencies.find((currency) => currency.code === input.currency_code);
  const firstDate = parseDate(input.start_date);
  const lastDate =
    firstDate !== null && catalog
      ? Math.min(
          firstDate + (catalog.rules.max_days - 1) * 86400000,
          Date.parse('9999-12-31T00:00:00Z'),
        )
      : null;
  const hasInput = !!(
    input.destination_id ||
    input.start_date ||
    input.end_date ||
    input.budget_amount ||
    input.interest_ids.length ||
    input.currency_code !== 'EUR'
  );

  function change<K extends keyof TripInput>(field: K, value: TripInput[K]) {
    const nextInput = { ...input, [field]: value };
    update({ [field]: value });
    setErrors((current) => {
      const next = { ...current };
      const affected =
        field === 'start_date' || field === 'end_date'
          ? ['start_date', 'end_date']
          : field === 'currency_code'
            ? ['currency_code', 'budget_amount']
            : [field];
      const invalid = catalog ? validateTrip(nextInput, catalog) : {};
      for (const name of affected) {
        if (
          (current[name] ||
            (field === 'currency_code' && name === 'budget_amount' && input.budget_amount)) &&
          invalid[name]
        )
          next[name] = invalid[name];
        else delete next[name];
      }
      return next;
    });
    setMessage('');
    setNotice('');
  }

  function checkField(field: keyof TripInput) {
    if (!catalog) return;
    const invalid = validateTrip(input, catalog);
    setErrors((current) => {
      const next = { ...current };
      if (invalid[field]) next[field] = invalid[field];
      else delete next[field];
      return next;
    });
  }

  function fillExample() {
    update(detailsInput(romeDetails()));
    setErrors({});
    setMessage('');
    setConfirmExample(false);
    setConfirmClear(false);
    setNotice('Rome example filled in. You can change any of these details.');
    requestAnimationFrame(() => document.getElementById('destination_id')?.focus());
  }

  function cancelExample() {
    setConfirmExample(false);
    requestAnimationFrame(() => exampleButton.current?.focus());
  }

  function cancelClear() {
    setConfirmClear(false);
    requestAnimationFrame(() => clearButton.current?.focus());
  }

  function clearDetails() {
    reset();
    setErrors({});
    setMessage('');
    setConfirmClear(false);
    setNotice('Your trip details have been cleared.');
    requestAnimationFrame(() => document.getElementById('destination_id')?.focus());
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog) return;
    const invalid = validateTrip(input, catalog);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      setMessage('Please check the highlighted fields.');
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    setMessage('');
    setConfirmExample(false);
    setConfirmClear(false);
    const details: ReviewedTrip = {
      destination: catalog.destinations.find(
        (city) => String(city.destination_id) === input.destination_id,
      )!,
      start_date: input.start_date,
      end_date: input.end_date,
      day_count: dayCount(input.start_date, input.end_date)!,
      budget_amount: normalizeBudget(input.budget_amount)!,
      currency_code: input.currency_code,
      interests: catalog.interests.filter((interest) =>
        input.interest_ids.includes(interest.interest_id),
      ),
      traveler_count: 1,
    };
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    setPreferences({ ...preferences, focus: details.interests.map((i) => i.name) });
    if (action === 'review') {
      review(details);
      navigate('/trips/review');
      return;
    }
    if (plan && hasChanges) setPendingPlan(details);
    else build(details);
  }
  async function build(details: ReviewedTrip) {
    if (busy) return;
    const controller = new AbortController();
    generation.current = controller;
    const previous = currentPlan.current;
    setPendingPlan(null);
    setBusy(true);
    setMessage('');
    try {
      const response = await post<{ plan: Plan }>(
        '/planning/preview',
        {
          details: {
            destination_id: details.destination.destination_id,
            start_date: details.start_date,
            end_date: details.end_date,
            budget_amount: details.budget_amount,
            currency_code: details.currency_code,
            interest_ids: details.interests.map((i) => i.interest_id),
          },
          preferences: { ...preferences, focus: details.interests.map((i) => i.name) },
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!isPlan(response.plan))
        throw new Error('The itinerary could not be validated. Your existing trip is unchanged.');
      if (currentPlan.current !== previous)
        throw new Error(
          'Your open trip changed while this plan was being built. Try again to use the latest version.',
        );
      review(response.plan.details);
      setPlan(response.plan);
      bindPlan(response.plan.id);
      setPendingPlan(null);
      navigate('/itinerary');
    } catch (error) {
      if (!controller.signal.aborted) {
        setPendingPlan(null);
        if (error instanceof ApiError) setErrors(error.fields);
        setMessage(
          error instanceof Error
            ? error.message
            : 'The itinerary could not be built. Your inputs are still here.',
        );
        requestAnimationFrame(() => feedback.current?.focus());
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const describedBy = (field: string, hint?: string) =>
    [hint, errors[field] ? `${field}-error` : ''].filter(Boolean).join(' ') || undefined;
  const errorText = (field: string) =>
    errors[field] ? (
      <p id={`${field}-error`} className="field-error">
        {errors[field]}
      </p>
    ) : null;

  return (
    <section
      id="trip-search"
      className="trip-page trip-creation-page"
      aria-label="Plan your itinerary"
    >
      <ConfirmDialog
        open={!!pendingPlan}
        title="Replace the open itinerary?"
        confirmLabel="Build itinerary"
        cancelLabel="Keep editing"
        onCancel={() => setPendingPlan(null)}
        onConfirm={() => {
          if (pendingPlan) build(pendingPlan);
        }}
      >
        <p>Your unsaved open itinerary will be replaced. Saved trips stay in your account.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmSearch}
        title="Use these search details?"
        confirmLabel="Use search details"
        cancelLabel="Keep current details"
        onCancel={() => {
          setConfirmSearch(false);
          setPendingSearch(null);
        }}
        onConfirm={() => {
          if (pendingSearch) update(pendingSearch);
          setConfirmSearch(false);
          setPendingSearch(null);
        }}
      >
        <p>
          This will update your current destination and dates. Your budget, interests, saved trips,
          and open itinerary will be kept.
        </p>
      </ConfirmDialog>

      <div className="trip-page-top">
        <Link to={user ? '/my-trips' : '/'} className="back-link">
          {user ? '← My trips' : '← Home'}
        </Link>
        <span className="field-hint">Plan at your pace</span>
      </div>
      <div className="trip-heading">
        <h1>Plan your trip</h1>
        <p>Choose where and when, tell us what you enjoy, then build your day-by-day itinerary.</p>
      </div>
      <div className="trip-scope">
        <span>One city</span>

        <span>{catalog ? `1–${catalog.rules.max_days} days` : 'Your dates, your pace'}</span>
        <p>Choose a city, dates, budget and interests. Exclusions are optional.</p>
      </div>
      <nav className="planning-waypoints" aria-label="Planning sections">
        <a href="#place-title">1. Destination & dates</a>
        <a href="#budget-title">2. Budget</a>
        <a href="#interests-title">3. Your travel style</a>
        <a href="#build-trip">4. Build itinerary</a>
      </nav>
      <div className="trip-layout">
        <div className="trip-form-panel">
          {loadError ? (
            <div role="alert" className="catalog-error">
              <h2>We couldn’t load the options.</h2>
              <p>{loadError}</p>
              <button className="button secondary" onClick={() => setAttempt((value) => value + 1)}>
                Try again
              </button>
            </div>
          ) : !catalog ? (
            <p className="panel-loading" role="status">
              Loading cities and interests…
            </p>
          ) : !catalog.destinations.length || !catalog.interests.length ? (
            <div className="catalog-error" role="alert">
              <h2>The trip options aren’t ready yet.</h2>
              <p>Please try again shortly. Your other details stay here.</p>
              <button className="button secondary" onClick={() => setAttempt((value) => value + 1)}>
                Try again
              </button>
            </div>
          ) : (
            <form noValidate onSubmit={handleSubmit} aria-busy={busy}>
              {notice ? (
                <p role="status" className="trip-notice">
                  {notice}
                </p>
              ) : null}
              {message ? (
                <div tabIndex={-1} ref={feedback} className="form-error" role="alert">
                  {message}
                  {catalogStale ? (
                    <button
                      type="button"
                      className="text-button"
                      disabled={busy}
                      onClick={() => setAttempt((value) => value + 1)}
                    >
                      Refresh cities and interests
                    </button>
                  ) : null}
                  {Object.keys(errors).length ? (
                    <ul className="error-links">
                      {Object.entries(errors).map(([field, reason]) => (
                        <li key={field}>
                          <a
                            href={`#${field}`}
                            onClick={(event) => {
                              event.preventDefault();
                              document.getElementById(field)?.focus();
                            }}
                          >
                            {reason}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              <fieldset disabled={busy}>
                <section className="trip-section" aria-labelledby="place-title">
                  <div className="section-heading">
                    <h2 id="place-title">Destination and dates</h2>
                  </div>
                  <div className="field">
                    <label htmlFor="destination_id">Destination city</label>
                    <select
                      id="destination_id"
                      name="destination_id"
                      value={input.destination_id}
                      onChange={(event) => change('destination_id', event.target.value)}
                      onBlur={() => {
                        if (input.destination_id) checkField('destination_id');
                      }}
                      aria-invalid={!!errors.destination_id}
                      aria-describedby={describedBy('destination_id', 'city-hint')}
                      required
                    >
                      <option value="">Choose a city</option>
                      {catalog.destinations.map((city) => (
                        <option key={city.destination_id} value={city.destination_id}>
                          {cityLabel(city)}
                        </option>
                      ))}
                    </select>
                    <p className="field-hint" id="city-hint">
                      One city per trip. Choose from the available destinations.
                    </p>
                    {errorText('destination_id')}
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="start_date">Start date</label>
                      <input
                        id="start_date"
                        name="start_date"
                        type="date"
                        min="1000-01-01"
                        max="9999-12-31"
                        value={input.start_date}
                        onChange={(event) => change('start_date', event.target.value)}
                        onBlur={() => {
                          if (input.start_date) checkField('start_date');
                        }}
                        aria-invalid={!!errors.start_date}
                        aria-describedby={describedBy('start_date')}
                        required
                      />
                      {errorText('start_date')}
                    </div>
                    <div className="field">
                      <label htmlFor="end_date">End date</label>
                      <input
                        id="end_date"
                        name="end_date"
                        type="date"
                        min={input.start_date || '1000-01-01'}
                        max={
                          lastDate === null
                            ? '9999-12-31'
                            : new Date(lastDate).toISOString().slice(0, 10)
                        }
                        value={input.end_date}
                        onChange={(event) => change('end_date', event.target.value)}
                        onBlur={() => {
                          if (input.end_date) checkField('end_date');
                        }}
                        aria-invalid={!!errors.end_date}
                        aria-describedby={describedBy('end_date', 'dates-hint')}
                        required
                      />
                      {errorText('end_date')}
                    </div>
                  </div>
                  <p className="field-hint dates-hint" id="dates-hint" aria-live="polite">
                    {days !== null && days <= catalog.rules.max_days
                      ? `${days} ${days === 1 ? 'day' : 'days'}, including your first and last day.`
                      : `Plan from 1 to ${catalog.rules.max_days} days, including your first and last day.`}
                  </p>
                </section>
                <section className="trip-section" aria-labelledby="budget-title">
                  <div className="section-heading">
                    <h2 id="budget-title">Budget</h2>
                  </div>
                  <p className="section-copy">
                    For activities, food, and getting around. Flights and accommodation are
                    separate.
                  </p>
                  <div className="form-row budget-row">
                    <div className="field">
                      <label htmlFor="budget_amount">Total trip budget</label>
                      <input
                        id="budget_amount"
                        name="budget_amount"
                        type="text"
                        inputMode={currency?.minor_units === 0 ? 'numeric' : 'decimal'}
                        autoComplete="off"
                        maxLength={30}
                        placeholder={currency?.minor_units === 0 ? '20000' : '200.00'}
                        value={input.budget_amount}
                        onChange={(event) => change('budget_amount', event.target.value)}
                        onBlur={() => {
                          if (input.budget_amount) checkField('budget_amount');
                        }}
                        aria-invalid={!!errors.budget_amount}
                        aria-describedby={describedBy('budget_amount', 'budget-hint')}
                        required
                      />
                      {errorText('budget_amount')}
                    </div>
                    <div className="field">
                      <label htmlFor="currency_code">Currency</label>
                      <select
                        id="currency_code"
                        name="currency_code"
                        value={input.currency_code}
                        onChange={(event) => change('currency_code', event.target.value)}
                        aria-invalid={!!errors.currency_code}
                        aria-describedby={describedBy('currency_code', 'currency-hint')}
                      >
                        {catalog.currencies.map((currency) => (
                          <option key={currency.code} value={currency.code}>
                            {currency.code} — {currency.name}
                          </option>
                        ))}
                      </select>
                      {errorText('currency_code')}
                    </div>
                  </div>
                  <p className="field-hint" id="budget-hint">
                    {currency?.minor_units === 0
                      ? 'Use a whole amount for Japanese yen. Zero is valid.'
                      : 'Use up to two decimal places, with a dot for decimals. Zero is valid.'}
                  </p>
                  <p className="field-hint" id="currency-hint">
                    Changing currency keeps the same number; it doesn’t convert your budget.
                  </p>
                </section>
                <section className="trip-section" aria-labelledby="interests-title">
                  <div className="section-heading">
                    <span>01</span>
                    <h2 id="interests-title">Interests</h2>
                    <span className="interest-count" aria-live="polite">
                      {input.interest_ids.length} selected
                    </span>
                  </div>
                  <fieldset
                    id="interest_ids"
                    tabIndex={-1}
                    className="interests-fieldset"
                    aria-describedby={describedBy('interest_ids', 'interests-hint')}
                    aria-invalid={!!errors.interest_ids}
                  >
                    <legend className="visually-hidden">Your interests</legend>
                    <p id="interests-hint" className="section-copy">
                      Choose at least one interest. You can select more than one.
                    </p>
                    <div className="interest-options">
                      {catalog.interests.map((interest) => (
                        <label key={interest.interest_id} className="interest-option">
                          <input
                            type="checkbox"
                            name="interest_ids"
                            value={interest.interest_id}
                            checked={input.interest_ids.includes(interest.interest_id)}
                            onChange={(event) =>
                              change(
                                'interest_ids',
                                event.target.checked
                                  ? [...input.interest_ids, interest.interest_id]
                                  : input.interest_ids.filter((id) => id !== interest.interest_id),
                              )
                            }
                          />
                          <span>{interest.name}</span>
                        </label>
                      ))}
                    </div>
                    {errorText('interest_ids')}
                  </fieldset>
                </section>
                <PlanningChoices prefs={preferences} setPrefs={setPreferences} />
                <div className="trip-form-actions" id="build-trip">
                  <button className="button" type="submit" value="build">
                    {busy ? 'Building itinerary…' : 'Build itinerary'} <Arrow />
                  </button>
                  {busy ? (
                    <p role="status">Organizing nearby stops and checking the schedule…</p>
                  ) : null}
                  <p>
                    Catalog preview covers up to three suggested days per city. Extra dates stay
                    open for your own plans. Check current opening hours and prices before visiting.
                  </p>
                  <p>
                    You’ll see the complete itinerary next. You can change any stop before saving.
                  </p>
                  <details className="manual-planning-option">
                    <summary>Prefer to arrange your own days?</summary>
                    <p>Review the outline and start with empty days instead of suggested stops.</p>
                    <button className="button secondary" type="submit" value="review">
                      Review trip details
                    </button>
                  </details>
                  <button
                    ref={clearButton}
                    className="text-button clear-details"
                    type="button"
                    onClick={() => {
                      setConfirmExample(false);
                      setConfirmClear(true);
                    }}
                  >
                    Clear details
                  </button>
                  {confirmClear ? (
                    <div
                      className="clear-confirmation"
                      role="group"
                      aria-labelledby="clear-title"
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          cancelClear();
                        }
                      }}
                    >
                      <p id="clear-title">Clear these trip details and start again?</p>
                      <div>
                        <button
                          ref={keepEditing}
                          type="button"
                          className="button secondary"
                          onClick={cancelClear}
                        >
                          Keep editing
                        </button>
                        <button type="button" className="text-button" onClick={clearDetails}>
                          Yes, clear details
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </fieldset>
            </form>
          )}
        </div>
        <aside className="trip-sidebar" aria-label="Your trip outline">
          <TripOutline input={input} catalog={catalog} />
          {catalog ? (
            <div className="trip-example-option">
              <p className="eyebrow">Try an example</p>
              <p>Fill in the three-day Rome outline, then change any details you need.</p>
              <button
                ref={exampleButton}
                type="button"
                className="text-link sample-fill"
                disabled={
                  busy || !catalog || !catalog.destinations.length || !catalog.interests.length
                }
                onClick={() => {
                  if (hasInput) {
                    setConfirmExample(true);
                    setConfirmClear(false);
                  } else fillExample();
                }}
              >
                Use the Rome example
              </button>
              {confirmExample ? (
                <div
                  className="example-confirmation"
                  role="group"
                  aria-labelledby="example-confirm-title"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      cancelExample();
                    }
                  }}
                >
                  <p id="example-confirm-title">Replace these details with the Rome example?</p>
                  <p>Your current trip details will be replaced. Saved trips stay as they are.</p>
                  <button
                    ref={keepMyDetails}
                    type="button"
                    className="button secondary"
                    onClick={cancelExample}
                  >
                    Keep my details
                  </button>
                  <button type="button" className="text-button" onClick={fillExample}>
                    Yes, use the example
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
