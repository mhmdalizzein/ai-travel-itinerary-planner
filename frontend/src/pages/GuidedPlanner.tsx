import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import { isPlan } from '../planner/storage';
import { ApiError, request } from '../api';
import { runAIJob } from '../planner/ai-jobs';
import type { Plan } from '../planner/model';
import { PlanningChoices } from '../components/PlanningChoices';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { TripOutline } from '../components/TripOutline';
import { IdeaChips } from '../components/IdeaChips';
import { CityStops } from '../components/CityStops';
import { detailsInput, romeDetails } from '../demo/rome';
import catalog from '../demo/catalog.json';
import {
  cityLabel,
  dateLabel,
  dayCount,
  normalizeBudget,
  validateTrip,
  type TripInput,
  type Destination,
} from '../trips';
import { destinationPhoto, destinationMedia } from '../data/destinations';

const categories = ['Destination', 'Budget & interests', 'Your days', 'Things to skip', 'Review'];
const headings = [
  'Where and when?',
  'What would you like to experience?',
  'How should your days feel?',
  'Anything you want to avoid?',
  'Ready to preview your trip?',
];
const descriptions = [
  'Any city in the world, for up to 30 days.',
  'In your own words — the more specific, the better.',
  'Your pace and the earliest time you want to start.',
  'Places or kinds of places to leave out. Optional.',
  'Check your answers, then build your itinerary.',
];

export function GuidedPlanner() {
  const { input, update, preferences, setPreferences, review, bindPlan, reset } = useTripDraft();
  const { plan, setPlan, hasChanges } = usePlanner();
  const { post } = useAuth();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const destinationChoice = query.get('destination');
  const placeQuery = query.get('place');
  const fromQuery = query.get('from');
  const focusDates = useRef(false);
  useEffect(() => {
    // Home's "Where are you going?" box hands over what the traveller typed.
    const typed = placeQuery?.trim().slice(0, 150);
    if (!typed) return;
    update({
      destination_text: typed,
      destination_id: '',
      destination: undefined,
      example_mode: false,
    });
    const from = fromQuery?.trim().slice(0, 150);
    if (preferences.stay || from)
      setPreferences({ ...preferences, stay: undefined, ...(from ? { origin: from } : {}) });
    setStep(0);
    focusDates.current = true;
    navigate('/plan', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeQuery]);
  useEffect(() => {
    if (!destinationChoice) return;
    if (catalog.destinations.some((c) => String(c.destination_id) === destinationChoice))
      update({
        destination_id: destinationChoice,
        destination: catalog.destinations.find(
          (c) => String(c.destination_id) === destinationChoice,
        ),
        destination_text: cityLabel(
          catalog.destinations.find((c) => String(c.destination_id) === destinationChoice)!,
        ),
        example_mode: false,
      });
    navigate('/plan', { replace: true });
  }, [destinationChoice, navigate, update]);
  const initial = Object.keys(validateTrip(input, catalog)).length ? 0 : 4;
  const [step, setStep] = useState(initial);
  const [visited, setVisited] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiAvailable, setAIAvailable] = useState(false);
  const [aiProvider, setAIProvider] = useState('');
  const [buildStage, setBuildStage] = useState('');
  const [buildSteps, setBuildSteps] = useState<string[]>([]);
  const [placeChoices, setPlaceChoices] = useState<string[]>([]);
  // Further cities as typed; each is looked up when the traveller moves on from step 1.
  const [stops, setStops] = useState<{ text: string; days: number; destination?: Destination }[]>(
    () =>
      (preferences.cities ?? []).map((c) => ({
        text: cityLabel(c.destination),
        days: c.days,
        destination: c.destination,
      })),
  );
  const activeRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    request<{ live_generation: boolean; provider?: string }>('/planning/status', {
      signal: abort.signal,
    })
      .then((s) => {
        setAIAvailable(s.live_generation === true);
        setAIProvider(s.provider ?? '');
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);
  const [resolving, setResolving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [clear, setClear] = useState(false);
  const [example, setExample] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(plan);
  latest.current = plan;
  const inFlight = useRef(false);
  const stepShown = useRef(step);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (focusDates.current) {
        // Arriving from Home with a destination: the next thing to answer is the dates.
        focusDates.current = false;
        document.getElementById('start_date')?.focus();
        return;
      }
      title.current?.focus({ preventScroll: true });
      // Every step starts at the very top of the page, with the steps bar in view.
      if (stepShown.current === step) return;
      stepShown.current = step;
      window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);
  const city =
    input.destination ??
    catalog.destinations.find((c) => String(c.destination_id) === input.destination_id);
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
  function writeInterests(value: string) {
    update({
      interests_text: value,
      interest_ids: catalog.interests.map((i) => i.interest_id),
      example_mode: false,
    });
    setPreferences({
      ...preferences,
      interests_text: value,
      focus: catalog.interests.map((i) => i.name),
    });
    setErrors({});
  }
  function go(next: number) {
    setStep(next);
    setVisited((v) => Math.max(v, next));
    setMessage('');
    setErrors({});
  }
  async function next(choice?: string) {
    let current = input;
    if (step === 0) {
      // A picked "Did you mean" place replaces the written text and is looked up again.
      const base = choice
        ? {
            ...input,
            destination_text: choice,
            destination_id: '',
            destination: undefined,
            example_mode: false,
          }
        : input;
      if (choice) update(base);
      setPlaceChoices([]);
      const text = (base.destination_text ?? (city ? cityLabel(city) : '')).trim();
      if (!text) {
        setErrors({ destination_id: 'Type the city or town you are visiting.' });
        setMessage('Add your destination before continuing.');
        requestAnimationFrame(() => feedback.current?.focus());
        return;
      }
      const dateErrors = validateTrip(input, catalog);
      if (dateErrors.start_date || dateErrors.end_date) {
        setErrors(
          Object.fromEntries(
            Object.entries(dateErrors).filter(([k]) => ['start_date', 'end_date'].includes(k)),
          ),
        );
        setMessage('Check the travel dates.');
        requestAnimationFrame(() => feedback.current?.focus());
        return;
      }
      if (!base.destination_id || (!base.destination && !base.example_mode)) {
        setResolving(true);
        setMessage('Finding your destination…');
        const abort = new AbortController();
        controller.current = abort;
        try {
          const response = await post<{ destination: Destination }>(
            '/destinations/resolve',
            { query: text },
            abort.signal,
          );
          if (abort.signal.aborted) return;
          const d = response.destination;
          if (
            !d ||
            !Number.isInteger(d.destination_id) ||
            !d.city_name ||
            !d.country_code ||
            !d.timezone_name
          )
            throw new Error('The destination could not be verified. Try again.');
          current = {
            ...base,
            destination_id: String(d.destination_id),
            destination: d,
            destination_text: cityLabel(d),
          };
          update(current);
        } catch (e) {
          if (!abort.signal.aborted) {
            if (e instanceof ApiError)
              setPlaceChoices(
                Object.entries(e.fields)
                  .filter(([key]) => key.startsWith('choice_'))
                  .map(([, value]) => value),
              );
            setErrors({
              destination_id:
                e instanceof Error ? e.message : 'Destination lookup failed. Try again.',
            });
            setMessage('Your answers are still here.');
            requestAnimationFrame(() => feedback.current?.focus());
          }
          return;
        } finally {
          if (!abort.signal.aborted) setResolving(false);
        }
      }
      if (!(await resolveStops(current))) return;
    }
    const invalid = validateTrip(current, catalog);
    if (step === 0 && !preferences.origin?.trim())
      invalid.origin = 'Tell us where you’re travelling from.';
    if (step === 1 && !(input.interests_text ?? interests.map((i) => i.name).join(', ')).trim())
      invalid.interest_ids = 'Tell us what you would like to experience.';
    if (step === 2 && !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(preferences.start)) {
      setMessage('Enter a valid time for your earliest activity.');
      return;
    }
    const fields =
      step === 0
        ? ['origin', 'destination_id', 'start_date', 'end_date']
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
  /** Checks and looks up the further cities. False when the traveller has something to fix. */
  async function resolveStops(current: TripInput) {
    const total = dayCount(current.start_date, current.end_date) ?? 0;
    const filled = stops.filter((s) => s.text.trim());
    if (filled.length !== stops.length) setStops(filled);
    const fail = (text: string) => {
      setErrors({ cities: text });
      setMessage('Check the cities on your trip.');
      requestAnimationFrame(() => feedback.current?.focus());
      return false;
    };
    if (filled.length && filled.reduce((n, s) => n + s.days, 0) >= total)
      return fail(
        `Your ${total} days must leave at least one day for ${current.destination?.city_name ?? 'the first city'}.`,
      );
    const resolved: typeof stops = [];
    for (const stop of filled) {
      if (stop.destination) {
        resolved.push(stop);
        continue;
      }
      setResolving(true);
      setMessage(`Finding ${stop.text.trim()}…`);
      try {
        const { destination: d } = await post<{ destination: Destination }>(
          '/destinations/resolve',
          { query: stop.text.trim() },
        );
        if (!d || !Number.isInteger(d.destination_id)) throw new Error('not found');
        resolved.push({ ...stop, text: cityLabel(d), destination: d });
      } catch (e) {
        setResolving(false);
        return fail(
          e instanceof Error && e.message !== 'not found'
            ? `${stop.text.trim()}: ${e.message}`
            : `We couldn’t find ${stop.text.trim()}. Check the spelling or add the country.`,
        );
      }
      setResolving(false);
    }
    const ids = [
      current.destination?.destination_id,
      ...resolved.map((s) => s.destination!.destination_id),
    ];
    if (new Set(ids).size !== ids.length) return fail('Add each city once.');
    setStops(resolved);
    const cities = resolved.map((s) => ({ destination: s.destination!, days: s.days }));
    const { cities: _old, ...rest } = preferences;
    void _old;
    setPreferences(cities.length ? { ...rest, cities } : rest);
    setMessage('');
    return true;
  }
  function useExample() {
    setStops([]);
    update({
      ...detailsInput(romeDetails()),
      destination: romeDetails().destination,
      destination_text: 'Rome, Italy',
      interests_text: 'History, local food, walking',
      example_mode: true,
    });
    setPreferences({
      focus: ['History', 'Food', 'Walking'],
      pace: 2,
      start: '09:30',
      walking: 'walk',
      avoid: [],
      exclude: '',
      interests_text: 'History, local food, walking',
      day_style: 'Relaxed days, two main activities and time for coffee.',
      // The departure city is never part of the example: it stays the traveller's own.
      ...(preferences.origin ? { origin: preferences.origin } : {}),
    });
    setExample(false);
    if (preferences.origin?.trim()) {
      go(4);
      return;
    }
    // The journey and prices depend on where the trip starts, so ask for it first.
    go(0);
    setErrors({ origin: 'Tell us where you’re travelling from.' });
    setMessage('Where are you travelling from? Then the Rome example is ready to build.');
    requestAnimationFrame(() => document.getElementById('origin')?.focus());
  }
  async function build() {
    if (inFlight.current) return;
    const invalid = validateTrip(input, catalog);
    if (!preferences.origin?.trim()) invalid.origin = 'Tell us where you’re travelling from.';
    if (Object.keys(invalid).length) {
      go(
        invalid.origin || invalid.destination_id || invalid.start_date || invalid.end_date ? 0 : 1,
      );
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
      const payload = {
        details: {
          destination_id: city!.destination_id,
          start_date: input.start_date,
          end_date: input.end_date,
          budget_amount: details.budget_amount,
          currency_code: input.currency_code,
          interest_ids: input.interest_ids,
        },
        preferences: {
          ...preferences,
          focus: interests.map((i) => i.name),
          interests_text: input.interests_text ?? interests.map((i) => i.name).join(', '),
        },
      };
      setBuildStage(
        aiAvailable && !input.example_mode ? 'Starting AI planning…' : 'Building your preview…',
      );
      setBuildSteps([]);
      const fingerprint = JSON.stringify(payload);
      if (!activeRequest.current || activeRequest.current.fingerprint !== fingerprint)
        activeRequest.current = { fingerprint, id: crypto.randomUUID() };
      const response =
        aiAvailable && !input.example_mode
          ? await runAIJob<{ plan: Plan }>(
              post,
              { kind: 'generate', ...payload },
              activeRequest.current.id,
              abort.signal,
              (stage, stages) => {
                setBuildStage(stage);
                setBuildSteps(stages);
              },
              () => {
                activeRequest.current = null;
              },
            )
          : await post<{ plan: Plan }>(
              input.example_mode ? '/planning/preview' : '/planning/discover',
              payload,
              abort.signal,
            );
      if (abort.signal.aborted) return;
      if (!isPlan(response.plan))
        throw new Error('We couldn’t validate this itinerary. Your current trip is unchanged.');
      if (latest.current !== before)
        throw new Error('Your open trip changed while this was building. Try again.');
      review(details);
      setPreferences(response.plan.planning?.preferences ?? preferences);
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
      setBusy(false);
      setBuildStage('');
    }
  }
  const fieldError = (name: string) =>
    errors[name] ? (
      <p className="field-error" id={`${name}-error`}>
        {errors[name]}
      </p>
    ) : null;
  const rows = [
    ['Travelling from', preferences.origin?.trim() || 'Add where you’re travelling from', 0],
    ['Destination', city ? cityLabel(city) : 'Choose a city', 0],
    ...(preferences.cities?.length
      ? [
          [
            'Route',
            [
              `${city?.city_name ?? 'First city'}: ${(dayCount(input.start_date, input.end_date) ?? 0) - preferences.cities.reduce((n, c) => n + c.days, 0)} days`,
              ...preferences.cities.map(
                (c) => `${c.destination.city_name}: ${c.days} ${c.days === 1 ? 'day' : 'days'}`,
              ),
            ].join(' → '),
            0,
          ] as const,
        ]
      : []),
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
    [
      'Interests',
      (input.interests_text ?? interests.map((i) => i.name).join(', ')) || 'Choose your interests',
      1,
    ],
    ['Daily style', `${preferences.day_style || 'Relaxed days'} · start ${preferences.start}`, 2],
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
          <h1>Plan your trip</h1>
          <p>Five quick steps to a day-by-day itinerary.</p>
        </div>
        <button
          type="button"
          className="text-button"
          disabled={busy || resolving}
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
      <div className={step === categories.length - 1 ? 'guided-grid is-review' : 'guided-grid'}>
        <div className="question-card">
          <div className="question-card-heading">
            <p className="step-count">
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
            aria-busy={busy || resolving}
            onSubmit={(event) => {
              event.preventDefault();
              if (step < 4) void next();
              else if (plan && hasChanges) setConfirm(true);
              else void build();
            }}
          >
            <fieldset disabled={busy || resolving}>
              {step === 0 ? (
                <div className="wizard-fields">
                  <div className="field">
                    <label htmlFor="origin">Travelling from</label>
                    <p className="field-hint" id="origin-hint">
                      Your city. We’ll show the flight, train, bus or taxi to get there.
                    </p>
                    <input
                      id="origin"
                      value={preferences.origin ?? ''}
                      maxLength={150}
                      placeholder="e.g. Beirut, Lebanon"
                      autoComplete="address-level2"
                      required
                      aria-invalid={!!errors.origin}
                      aria-describedby={errors.origin ? 'origin-hint origin-error' : 'origin-hint'}
                      onChange={(e) => {
                        setPreferences({ ...preferences, origin: e.target.value });
                        setErrors({});
                      }}
                    />
                    {fieldError('origin')}
                  </div>
                  <div className="field">
                    <label htmlFor="destination_id">Destination city</label>
                    <input
                      id="destination_id"
                      value={input.destination_text ?? (city ? cityLabel(city) : '')}
                      maxLength={150}
                      placeholder="Any city or town, anywhere"
                      autoComplete="off"
                      aria-invalid={!!errors.destination_id}
                      aria-describedby={errors.destination_id ? 'destination_id-error' : undefined}
                      onChange={(e) => {
                        update({
                          destination_text: e.target.value,
                          destination_id: '',
                          destination: undefined,
                          example_mode: false,
                        });
                        // A place to stay belongs to one destination; a new city clears it.
                        if (preferences.stay) setPreferences({ ...preferences, stay: undefined });
                        setErrors({});
                        setMessage('');
                        setPlaceChoices([]);
                      }}
                    />
                    {fieldError('destination_id')}
                    {placeChoices.length ? (
                      <div className="place-choices" role="group" aria-label="Matching places">
                        <p>Which one do you mean?</p>
                        {placeChoices.map((choice) => (
                          <button
                            key={choice}
                            type="button"
                            className="chip"
                            onClick={() => void next(choice)}
                          >
                            {choice}
                          </button>
                        ))}
                      </div>
                    ) : null}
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
                  {!input.example_mode ? (
                    <CityStops
                      stops={stops}
                      total={dayCount(input.start_date, input.end_date) ?? 0}
                      first={city?.city_name ?? input.destination_text?.split(',')[0] ?? ''}
                      error={errors.cities}
                      onChange={(next) => {
                        setStops(next);
                        setErrors({});
                        setMessage('');
                      }}
                    />
                  ) : null}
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
                      <input
                        id="currency_code"
                        value={input.currency_code}
                        maxLength={3}
                        autoCapitalize="characters"
                        onChange={(e) => change('currency_code', e.target.value.toUpperCase())}
                        placeholder="USD"
                      />
                      {fieldError('currency_code')}
                    </div>
                  </div>
                  <p className="field-hint">
                    For activities, food and getting around. Flights and hotels are separate.
                  </p>
                  <div className="field">
                    <label htmlFor="interest_ids">Your interests</label>
                    <textarea
                      id="interest_ids"
                      value={input.interests_text ?? interests.map((i) => i.name).join(', ')}
                      rows={4}
                      maxLength={1000}
                      placeholder="For example: Moorish architecture, local food, ceramics and quiet places for photos."
                      aria-invalid={!!errors.interest_ids}
                      aria-describedby={errors.interest_ids ? 'interest_ids-error' : undefined}
                      onChange={(e) => writeInterests(e.target.value)}
                    />
                    <IdeaChips
                      label="Interest ideas"
                      ideas={[
                        'History',
                        'Local food',
                        'Art and museums',
                        'Architecture',
                        'Parks and nature',
                        'Markets',
                        'Viewpoints',
                      ]}
                      value={input.interests_text ?? ''}
                      onAdd={writeInterests}
                    />
                    {fieldError('interest_ids')}
                  </div>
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
                    {city && destinationMedia[city.destination_id] ? (
                      <img
                        src={destinationPhoto(city.destination_id)}
                        alt={cityLabel(city)}
                        width="960"
                        height="653"
                      />
                    ) : null}
                    <div>
                      <strong>
                        {[
                          city?.city_name,
                          ...(preferences.cities ?? []).map((c) => c.destination.city_name),
                        ]
                          .filter(Boolean)
                          .join(' → ')}
                      </strong>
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
                    {input.example_mode
                      ? 'This builds the Rome example trip.'
                      : aiAvailable
                        ? 'AI uses your written answers and real places nearby, checks walking routes, then validates your schedule.'
                        : 'We’ll find real places near your destination and group them into easy days.'}{' '}
                    Check opening hours and prices before you go.
                  </p>
                  {aiAvailable && aiProvider === 'gemini' && !input.example_mode ? (
                    <p className="free-ai-note">
                      Please keep personal details out of your answers.{' '}
                      <a
                        href="https://aistudio.google.com/docs/terms#data-use-unpaid"
                        target="_blank"
                        rel="noreferrer"
                      >
                        AI data terms ↗
                      </a>
                    </p>
                  ) : null}
                </>
              ) : null}
              <div className="wizard-actions">
                {step > 0 ? (
                  <button className="button secondary" type="button" onClick={() => go(step - 1)}>
                    Back
                  </button>
                ) : (
                  <span />
                )}
                {step === 3 ? (
                  <button
                    className="button secondary wizard-skip"
                    type="button"
                    onClick={() => {
                      // Nothing to leave out: clear the answer and move on.
                      setPreferences({ ...preferences, exclude: '', avoid: [] });
                      go(4);
                    }}
                  >
                    Skip
                  </button>
                ) : null}
                <button className="button" type="submit">
                  {resolving
                    ? 'Finding destination…'
                    : busy
                      ? 'Building your itinerary…'
                      : step === 4
                        ? 'Build itinerary'
                        : `Next: ${categories[step + 1]}`}{' '}
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </fieldset>
          </form>
          {busy ? (
            <div className="build-status">
              <span className="spinner" aria-hidden="true" />
              <p role="status">{buildStage} It opens automatically when ready.</p>
              {buildSteps.length > 1 ? (
                <ol className="build-steps" aria-label="Steps done so far">
                  {buildSteps.map((text, n) => (
                    <li key={text} data-done={n < buildSteps.length - 1}>
                      <span aria-hidden="true">{n < buildSteps.length - 1 ? '✓' : '●'}</span> {text}
                    </li>
                  ))}
                </ol>
              ) : null}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  controller.current?.abort();
                  setBusy(false);
                  setMessage('Building cancelled. Your current trip is unchanged.');
                }}
              >
                Cancel building
              </button>
            </div>
          ) : null}
        </div>
        <aside className="wizard-outline">
          {/* Review already lists every answer, so the summary would only repeat it. */}
          {step < categories.length - 1 ? <TripOutline input={input} catalog={catalog} /> : null}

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
