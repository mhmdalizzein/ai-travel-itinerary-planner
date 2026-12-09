import { useRef, useState, useEffect, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTripDraft } from '../trip-draft';
import { usePlanner } from '../planner/context';
import {
  buildCuratedPlan,
  curatedCatalog,
  isCatalogCity,
  type PlaceCatalog,
  type PlanningPreferences,
} from '../planner/curated';
import { destinationPhoto, destinationMedia } from '../data/destinations';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { money, cents } from '../planner/model';
import { request } from '../api';

export function TripPreferences() {
  const { reviewed, bindPlan } = useTripDraft();
  const { plan, setPlan, hasChanges } = usePlanner();
  const navigate = useNavigate();
  const [places, setPlaces] = useState<PlaceCatalog>(curatedCatalog);
  useEffect(() => {
    if (!reviewed) return;
    const controller = new AbortController();
    void request<{ city: PlaceCatalog[number] }>(
      `/places?destination_id=${reviewed.destination.destination_id}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (
          !controller.signal.aborted &&
          response.city?.destinationId === reviewed.destination.destination_id &&
          isCatalogCity(response.city)
        )
          setPlaces([response.city]);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [reviewed?.destination.destination_id]);
  const [prefs, setPrefs] = useState<PlanningPreferences>({
    focus: reviewed?.interests.map((i) => i.name) ?? [],
    pace: 2,
    start: '09:30',
    walking: 'walk',
    avoid: [],
    exclude: '',
  });
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    document.title = 'Your travel style — Itinerary';
  }, []);
  if (!reviewed) return <Navigate to="/trips/new" replace />;
  const details = reviewed;
  function build() {
    const next = buildCuratedPlan(details, prefs, places);
    if (!next.days.some((d) => d.activities.length)) {
      setError(
        'These exclusions leave no matching places. Remove an exclusion or create an empty itinerary from the review.',
      );
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    setPlan(next);
    bindPlan(next.id);
    navigate('/itinerary');
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!prefs.focus.length) {
      setError('Choose at least one interest to focus on.');
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    if (plan && hasChanges) setConfirm(true);
    else build();
  }
  return (
    <section className="trip-page preferences-page">
      <Link className="back-link" to="/trips/review">
        ← Back to your trip details
      </Link>
      <div className="preferences-intro">
        <span className="section-kicker">YOUR TRIP, YOUR WAY</span>
        <h1>A few things before we plan.</h1>
        <p>
          Five questions to make these days fit you. Your answers shape the places, timing, and room
          to take a break.
        </p>
      </div>
      <div className="preferences-grid">
        <form onSubmit={submit} className="preferences-form">
          {error ? (
            <p ref={feedback} tabIndex={-1} className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <fieldset>
            <legend>
              <span>01</span> What would you like more of?
            </legend>
            <p>We’ll prioritize these interests when choosing neighborhoods.</p>
            <div className="preference-chips">
              {['History', 'Art', 'Nature', 'Food', 'Walking', 'Architecture'].map((name) => (
                <label key={name}>
                  <input
                    type="checkbox"
                    checked={prefs.focus.includes(name)}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        focus: e.target.checked
                          ? [...prefs.focus, name]
                          : prefs.focus.filter((i) => i !== name),
                      })
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>
              <span>02</span> How full should your days feel?
            </legend>
            <div className="choice-pair">
              {([2, 3] as const).map((n) => (
                <label key={n} className={prefs.pace === n ? 'selected' : ''}>
                  <input
                    type="radio"
                    name="pace"
                    value={n}
                    checked={prefs.pace === n}
                    onChange={() => setPrefs({ ...prefs, pace: n })}
                  />
                  <strong>{n === 2 ? 'Take it slow' : 'See a little more'}</strong>
                  <span>{n} main activities, with a proper break.</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>
              <span>03</span> When do you like to start?
            </legend>
            <label className="field">
              <span>Earliest activity</span>
              <select
                value={prefs.start}
                onChange={(e) => setPrefs({ ...prefs, start: e.target.value })}
              >
                <option value="08:30">08:30 — early start</option>
                <option value="09:30">09:30 — no rushed mornings</option>
                <option value="10:30">10:30 — a slow morning</option>
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend>
              <span>04</span> How much walking suits you?
            </legend>
            <label className="field">
              <span>Walking preference</span>
              <select
                value={prefs.walking}
                onChange={(e) =>
                  setPrefs({ ...prefs, walking: e.target.value as PlanningPreferences['walking'] })
                }
              >
                <option value="walk">Happy to explore on foot</option>
                <option value="short">Shorter walks between stops</option>
              </select>
            </label>
            <p>
              We keep each day in one neighborhood. Shorter walks limit how far apart selected stops
              can be; step-free access still needs checking.
            </p>
          </fieldset>
          <fieldset>
            <legend>
              <span>05</span> What should we leave out?
            </legend>
            <div className="preference-chips">
              {['Museums', 'Shopping', 'Hills and stairs', 'Busy landmarks'].map((name) => (
                <label key={name}>
                  <input
                    type="checkbox"
                    checked={prefs.avoid.includes(name)}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        avoid: e.target.checked
                          ? [...prefs.avoid, name]
                          : prefs.avoid.filter((i) => i !== name),
                      })
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
            <label className="field">
              <span>Specific places or categories to skip (optional)</span>
              <input
                maxLength={300}
                placeholder="For example: Louvre, markets"
                value={prefs.exclude}
                onChange={(e) => setPrefs({ ...prefs, exclude: e.target.value })}
              />
            </label>
            <p>
              Separate names or categories with commas. These are matched to our catalog; unusual
              requests may need manual editing.
            </p>
          </fieldset>
          <button type="submit" className="button full-width">
            Build my itinerary <span aria-hidden="true">→</span>
          </button>
        </form>
        <aside className="preferences-summary">
          <img
            src={destinationPhoto(details.destination.destination_id)}
            alt={details.destination.city_name}
            width="960"
            height="653"
          />
          <div>
            <span className="section-kicker">
              {destinationMedia[details.destination.destination_id].country}
            </span>
            <h2>{details.destination.city_name}</h2>
            <p>
              {details.day_count} {details.day_count === 1 ? 'day' : 'days'} ·{' '}
              {money(cents(details.budget_amount), details.currency_code)} total budget
            </p>
            <hr />
            <h3>What goes into your plan</h3>
            <ul>
              <li>Source-linked places with coordinates</li>
              <li>One neighborhood per day</li>
              <li>Two or three main activities</li>
              <li>Time for lunch, coffee, or doing nothing</li>
            </ul>
            <p className="field-hint">
              Plans use our curated catalog. Opening hours, tickets, and restaurant availability
              need checking. You can verify walking estimates after the plan opens.
            </p>
            <p className="field-hint">
              The catalog covers up to three suggested days per city. Extra days stay open for your
              own plans.
            </p>
          </div>
        </aside>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Replace the open itinerary?"
        confirmLabel="Build my itinerary"
        cancelLabel="Keep editing"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          build();
        }}
      >
        <p>Your unsaved open itinerary will be replaced. Saved trips stay in your account.</p>
      </ConfirmDialog>
    </section>
  );
}
