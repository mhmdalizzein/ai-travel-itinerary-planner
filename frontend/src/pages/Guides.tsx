import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { guideCost, loadGuides, type GuideSummary } from '../guides/guides';
import { photo, photoCredit } from '../home/city-photos';

const lengths = [
  { key: 'any', label: 'Any length' },
  { key: 'short', label: '1–2 days' },
  { key: 'long', label: '3 days or more' },
] as const;

/** Our own ready-made trips, to open and use as a starting point. */
export function Guides() {
  const [guides, setGuides] = useState<GuideSummary[] | null>(null);
  const [error, setError] = useState('');
  const [city, setCity] = useState('');
  const [length, setLength] = useState<(typeof lengths)[number]['key']>('any');
  useEffect(() => {
    const abort = new AbortController();
    loadGuides(abort.signal)
      .then((list) => !abort.signal.aborted && setGuides(list))
      .catch(
        (e) => !abort.signal.aborted && setError(e instanceof Error ? e.message : 'Try again.'),
      );
    return () => abort.abort();
  }, []);
  const shown = useMemo(() => {
    const key = city.trim().toLowerCase();
    return (guides ?? []).filter(
      (g) =>
        (!key || `${g.city} ${g.country}`.toLowerCase().includes(key)) &&
        (length === 'any' || (length === 'short' ? g.days <= 2 : g.days >= 3)),
    );
  }, [guides, city, length]);

  return (
    <section className="guides-page">
      <header className="guides-head">
        <h1>Trip guides</h1>
        <p>
          Ready-made itineraries with real places, checked walking routes and estimated costs. Open
          one, then make it yours with your own dates and departure city.
        </p>
      </header>
      <div className="guides-filters" role="search">
        <label htmlFor="guide-city">City</label>
        <input
          id="guide-city"
          type="search"
          placeholder="Search a city"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <div className="guides-length" role="group" aria-label="Trip length">
          {lengths.map((l) => (
            <button
              key={l.key}
              type="button"
              className="chip"
              aria-pressed={length === l.key}
              onClick={() => setLength(l.key)}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : !guides ? (
        <p role="status">Loading guides…</p>
      ) : shown.length ? (
        <ul className="guide-grid" aria-label="Guides">
          {shown.map((g) => (
            <li key={g.slug}>
              <Link className="guide-card" to={`/guides/${g.slug}`}>
                <img
                  src={photo(g.photo)}
                  title={photoCredit(g.photo)}
                  alt=""
                  aria-hidden="true"
                  width="480"
                  height="320"
                  loading="lazy"
                />
                <span className="guide-card-body">
                  <strong>{g.title}</strong>
                  <span className="guide-card-place">
                    {g.city}, {g.country}
                  </span>
                  <span className="guide-card-stops">{g.highlights.join(' · ')}</span>
                  <span className="guide-card-cost">
                    About {guideCost(g)} for sights, meals and local travel (estimate)
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="guides-empty">
          No guide for that yet. <Link to="/plan">Plan your own trip</Link> to any city instead.
        </p>
      )}
    </section>
  );
}
