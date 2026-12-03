import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ApiError, request } from '../api';
import { useAuth } from '../auth';
import { Arrow } from '../components/Arrow';
import { isDemo } from '../config';
import { detailsInput, romeDetails } from '../demo/rome';
import { useTripDraft } from '../trip-draft';
import {
  cityLabel,
  dayCount,
  validateTrip,
  type Catalog,
  type ReviewedTrip,
  type TripInput,
} from '../trips';

export function TripDetails() {
  const { user, post, refresh } = useAuth();
  const { input, update, review, reset } = useTripDraft();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState('');
  const [catalogStale, setCatalogStale] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const submission = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  const draftRef = useRef({ input, update });
  draftRef.current = { input, update };

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setLoadError('');
    setCatalog(null);
    request<Catalog>('/catalog', { signal: controller.signal })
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
  useEffect(() => () => submission.current?.abort(), []);
  useEffect(() => {
    if (confirmClear) keepEditing.current?.focus();
  }, [confirmClear]);

  if (!user) return <Navigate to="/login" replace />;
  const days = dayCount(input.start_date, input.end_date);

  function change<K extends keyof TripInput>(field: K, value: TripInput[K]) {
    update({ [field]: value });
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      if (field === 'start_date' || field === 'end_date') {
        delete next.start_date;
        delete next.end_date;
      }
      if (field === 'currency_code') delete next.budget_amount;
      return next;
    });
    setMessage('');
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
    requestAnimationFrame(() => document.getElementById('destination_id')?.focus());
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog || busy) return;
    const invalid = validateTrip(input, catalog);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      setMessage('Please check the highlighted fields.');
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    const controller = new AbortController();
    submission.current = controller;
    setBusy(true);
    setMessage('');
    try {
      const result = await post<{ trip_details: ReviewedTrip }>(
        '/trip-details/validate',
        {
          ...input,
          destination_id: Number(input.destination_id),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      review(result.trip_details);
      navigate('/trips/review');
    } catch (error) {
      if (controller.signal.aborted) return;
      setErrors(error instanceof ApiError ? error.fields : {});
      setCatalogStale(
        error instanceof ApiError && !!(error.fields.destination_id || error.fields.interest_ids),
      );
      setMessage(
        error instanceof Error ? error.message : 'We couldn’t check the details. Please try again.',
      );
      requestAnimationFrame(() => feedback.current?.focus());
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
    <section className="trip-page">
      <Link to="/workspace" className="back-link">
        ← Your workspace
      </Link>
      <div className="trip-heading">
        <p className="eyebrow">START WITH THE BASICS</p>
        <h1>Where are you heading?</h1>
        <p>A city, a few dates, and a little of what you enjoy.</p>
      </div>
      <div className="trip-layout">
        <div>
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
                              if (isDemo) {
                                event.preventDefault();
                                document.getElementById(field)?.focus();
                              }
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
                    <span>01</span>
                    <h2 id="place-title">A place and a time</h2>
                  </div>
                  <div className="field">
                    <label htmlFor="destination_id">Destination city</label>
                    <select
                      id="destination_id"
                      name="destination_id"
                      value={input.destination_id}
                      onChange={(event) => change('destination_id', event.target.value)}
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
                        max="9999-12-31"
                        value={input.end_date}
                        onChange={(event) => change('end_date', event.target.value)}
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
                    <span>02</span>
                    <h2 id="budget-title">A budget to work with</h2>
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
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={30}
                        placeholder="200.00"
                        value={input.budget_amount}
                        onChange={(event) => change('budget_amount', event.target.value)}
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
                    Use a whole amount or up to two decimal places. A zero budget is welcome.
                  </p>
                  <p className="field-hint" id="currency-hint">
                    Changing currency keeps the same number; it doesn’t convert your budget.
                  </p>
                </section>
                <section className="trip-section" aria-labelledby="interests-title">
                  <div className="section-heading">
                    <span>03</span>
                    <h2 id="interests-title">What draws you in?</h2>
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
                      Choose at least one. There’s room for more than one kind of day.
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
                <div className="trip-form-actions">
                  <button className="button" type="submit">
                    {busy ? 'Checking your details…' : 'Review trip details'}
                    <Arrow />
                  </button>
                  <p>For one traveler. You can adjust these details before planning.</p>
                  <button
                    ref={clearButton}
                    className="text-button clear-details"
                    type="button"
                    onClick={() => setConfirmClear(true)}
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
        <aside className="trip-note">
          <p className="eyebrow">A SMALL START</p>
          <h2>
            Leave a little room <br />
            for discovery.
          </h2>
          <p>
            The best plans start with the things you care about. We’ll keep the details together
            while you decide.
          </p>
          <div className="note-divider" />
          <p className="note-caption">
            These details aren’t a saved itinerary yet. They stay here while you move around the
            app. Closing or refreshing this page will clear them.
          </p>
          {isDemo ? (
            <button
              type="button"
              className="button secondary sample-fill"
              onClick={() => {
                update(detailsInput(romeDetails()));
                setErrors({});
                setMessage('Rome example filled in. Review the details when you’re ready.');
              }}
            >
              Use the Rome example
            </button>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
