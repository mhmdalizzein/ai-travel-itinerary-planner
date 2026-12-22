import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import {
  guideCost,
  guidePhoto,
  guideRoute,
  LEG_ICON,
  LEG_NAME,
  loadGuide,
  tripFromGuide,
  type Guide as GuideData,
} from '../guides/guides';
import { photoCredit } from '../home/city-photos';
import { Glyph } from '../components/Icon';
import { usePlanner } from '../planner/context';
import { ItineraryPreview } from '../planner/ItineraryPreview';
import { useTripDraft } from '../trip-draft';
import { dateLabel, type Destination } from '../trips';

const today = () => new Date().toISOString().slice(0, 10);

/** One ready-made trip: read it, then copy it into your own trip with your city and dates. */
export function Guide() {
  const { slug = '' } = useParams();
  const { post } = useAuth();
  const { plan, setPlan, hasChanges } = usePlanner();
  const { bindPlan } = useTripDraft();
  const navigate = useNavigate();
  const [guide, setGuide] = useState<GuideData | null>(null);
  const [error, setError] = useState('');
  const [origin, setOrigin] = useState(plan?.planning?.preferences.origin ?? '');
  const [start, setStart] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const feedback = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    setGuide(null);
    setError('');
    loadGuide(slug, abort.signal)
      .then((g) => !abort.signal.aborted && setGuide(g))
      .catch(
        (e) => !abort.signal.aborted && setError(e instanceof Error ? e.message : 'Try again.'),
      );
    return () => abort.abort();
  }, [slug]);

  async function use(event: FormEvent) {
    event.preventDefault();
    if (!guide || busy) return;
    const invalid: Record<string, string> = {};
    if (origin.trim().length < 2) invalid.origin = 'Tell us where you’re travelling from.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start < today())
      invalid.start = 'Choose a start date from today on.';
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      setMessage('Check the highlighted answers.');
      requestAnimationFrame(() => feedback.current?.focus());
      return;
    }
    setBusy(true);
    setMessage('Preparing your trip…');
    try {
      // The city is looked up again so the trip uses this installation's own records.
      const resolve = async (query: string) =>
        (await post<{ destination: Destination }>('/destinations/resolve', { query })).destination;
      const destination = await resolve(guide.query);
      const more: Destination[] = [];
      for (const stop of guideRoute(guide).slice(1)) more.push(await resolve(stop.query));
      setPlan(tripFromGuide(guide, destination, start, origin, more));
      bindPlan(null);
      navigate('/itinerary');
    } catch (e) {
      setMessage(
        e instanceof ApiError || e instanceof Error ? e.message : 'The trip could not be opened.',
      );
      requestAnimationFrame(() => feedback.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <section className="shared-trip-missing">
        <h1>This guide isn’t available</h1>
        <p>{error}</p>
        <Link className="button" to="/guides">
          See all guides
        </Link>
      </section>
    );
  if (!guide)
    return (
      <p className="map-loading" role="status">
        Opening the guide…
      </p>
    );
  const route = guideRoute(guide);
  const field = (name: string) =>
    errors[name] ? (
      <p id={`${name}-error`} className="field-error">
        {errors[name]}
      </p>
    ) : null;
  return (
    <div className="guide-page">
      <Link className="back-link" to="/guides">
        ← All guides
      </Link>
      <header className="guide-hero">
        <img
          src={guidePhoto(guide, false)}
          title={guide.photo ? photoCredit(guide.photo) : 'Photo: Wikipedia'}
          alt={`${guide.city}, ${guide.country}`}
          referrerPolicy="no-referrer"
          onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
        />
        <div>
          <p className="shared-tag">
            Trip guide · {guide.days} days
            {route.length > 1 ? ` · ${route.length} cities` : ''}
          </p>
          <h1>{guide.title}</h1>
          <p>{guide.interests}</p>
          <p className="guide-cost">
            About {guideCost(guide)} for sights, meals and local travel (estimates). Flights
            {route.length > 1 ? ', travel between cities' : ''} and the hotel are not included.
          </p>
          <p className="guide-basis">
            Built by us from OpenStreetMap and Wikipedia places, with walking routes checked on{' '}
            {dateLabel(guide.built_at)}. Check opening hours and prices before you go.
          </p>
        </div>
      </header>
      {route.length > 1 || guide.visa ? (
        <section className="guide-journey" aria-labelledby="guide-journey-title">
          <h2 id="guide-journey-title">The route</h2>
          {route.length > 1 ? (
            <ol className="journey-steps">
              {route.map((stop, i) => {
                const leg = guide.legs?.[i];
                return (
                  <li key={stop.city}>
                    <div className="journey-city">
                      <span className="journey-dot" aria-hidden="true">
                        <Glyph name="pin" />
                      </span>
                      <strong>{stop.city}</strong>
                      <span>
                        {stop.country} · {stop.days} {stop.days === 1 ? 'day' : 'days'}
                      </span>
                    </div>
                    {leg && i < route.length - 1 ? (
                      <div className="journey-leg">
                        <span className="journey-leg-icon" aria-hidden="true">
                          <Glyph name={LEG_ICON[leg.by]} />
                        </span>
                        <span>
                          <strong>
                            By {LEG_NAME[leg.by]}, {leg.time}
                          </strong>
                          <small>{leg.note}</small>
                        </span>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
          {guide.visa ? (
            <p className="journey-visa">
              <Glyph name="passport" /> {guide.visa}
            </p>
          ) : null}
          {route.length > 1 ? <p className="guide-basis">Typical journey times.</p> : null}
        </section>
      ) : null}
      <form className="guide-use" onSubmit={use} noValidate aria-busy={busy}>
        <h2>Use this trip</h2>
        {message ? (
          <p
            ref={feedback}
            tabIndex={-1}
            className={Object.keys(errors).length ? 'form-error' : 'form-status'}
            role={Object.keys(errors).length ? 'alert' : 'status'}
          >
            {message}
          </p>
        ) : null}
        <div className="guide-use-fields">
          <div className="field">
            <label htmlFor="guide-origin">Travelling from</label>
            <input
              id="guide-origin"
              value={origin}
              maxLength={150}
              placeholder="e.g. Beirut, Lebanon"
              autoComplete="address-level2"
              onChange={(e) => setOrigin(e.target.value)}
              aria-invalid={!!errors.origin}
              aria-describedby={errors.origin ? 'origin-error' : undefined}
              required
            />
            {field('origin')}
          </div>
          <div className="field">
            <label htmlFor="guide-start">First day</label>
            <input
              id="guide-start"
              type="date"
              min={today()}
              value={start}
              onChange={(e) => setStart(e.target.value)}
              aria-invalid={!!errors.start}
              aria-describedby={errors.start ? 'start-error' : undefined}
              required
            />
            {field('start')}
          </div>
        </div>
        {plan && hasChanges ? (
          <p className="field-hint">This replaces the trip you have open, which isn’t saved.</p>
        ) : null}
        <button className="button" type="submit" disabled={busy}>
          {busy ? 'Preparing…' : 'Use this trip'}
        </button>
      </form>
      <ItineraryPreview shared={guide.plan} />
    </div>
  );
}
