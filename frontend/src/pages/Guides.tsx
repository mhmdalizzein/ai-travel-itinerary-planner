import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  guideCost,
  guideCountries,
  guidePhoto,
  guideRoute,
  LEG_ICON,
  LEG_NAME,
  loadGuides,
  type GuideSummary,
} from '../guides/guides';
import { CONTINENTS, ContinentIcon, WorldMap, type Continent } from '../guides/continents';
import { photoCredit } from '../home/city-photos';
import { Glyph } from '../components/Icon';

const lengths = [
  { key: 'any', label: 'Any length' },
  { key: 'short', label: '1–3 days' },
  { key: 'long', label: 'A week or more' },
] as const;
const kinds = [
  { key: 'any', label: 'Any trip' },
  { key: 'one', label: 'One city' },
  { key: 'many', label: 'Several cities' },
] as const;

/** Our own ready-made trips: pick a part of the world, then a city or a route through several. */
export function Guides() {
  const [guides, setGuides] = useState<GuideSummary[] | null>(null);
  const [error, setError] = useState('');
  const [city, setCity] = useState('');
  const [continent, setContinent] = useState<Continent | null>(null);
  const [length, setLength] = useState<(typeof lengths)[number]['key']>('any');
  const [kind, setKind] = useState<(typeof kinds)[number]['key']>('any');
  useEffect(() => {
    const abort = new AbortController();
    loadGuides(abort.signal)
      .then((list) => !abort.signal.aborted && setGuides(list))
      .catch(
        (e) => !abort.signal.aborted && setError(e instanceof Error ? e.message : 'Try again.'),
      );
    return () => abort.abort();
  }, []);
  const counts = useMemo(() => {
    const out: Partial<Record<Continent, number>> = {};
    for (const g of guides ?? []) if (g.continent) out[g.continent] = (out[g.continent] ?? 0) + 1;
    return out;
  }, [guides]);
  const shown = useMemo(() => {
    const key = city.trim().toLowerCase();
    return (guides ?? []).filter((g) => {
      const route = guideRoute(g);
      return (
        (!key ||
          route.some((r) => `${r.city} ${r.country}`.toLowerCase().includes(key)) ||
          g.title.toLowerCase().includes(key)) &&
        (!continent || g.continent === continent) &&
        (length === 'any' || (length === 'short' ? g.days <= 3 : g.days >= 5)) &&
        (kind === 'any' || (kind === 'one' ? route.length === 1 : route.length > 1))
      );
    });
  }, [guides, city, continent, length, kind]);

  return (
    <section className="guides-page">
      <header className="guides-head">
        <div>
          <h1>Trip guides</h1>
        </div>
        <WorldMap selected={continent} counts={counts} onPick={setContinent} />
      </header>

      <div className="guides-continents" role="group" aria-label="Part of the world">
        <button
          type="button"
          className="continent-chip"
          aria-pressed={continent === null}
          onClick={() => setContinent(null)}
        >
          <span className="continent-all" aria-hidden="true">
            <Glyph name="pin" />
          </span>
          <span>Everywhere</span>
          <small>{guides?.length ?? ''}</small>
        </button>
        {CONTINENTS.map((c) => (
          <button
            key={c.key}
            type="button"
            className="continent-chip"
            aria-pressed={continent === c.key}
            disabled={guides !== null && !counts[c.key]}
            onClick={() => setContinent(continent === c.key ? null : c.key)}
          >
            <ContinentIcon continent={c.key} />
            <span>{c.label}</span>
            <small>{counts[c.key] ?? 0}</small>
          </button>
        ))}
      </div>

      <div className="guides-filters" role="search">
        <label htmlFor="guide-city">City</label>
        <input
          id="guide-city"
          type="search"
          placeholder="Search a city or country"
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
        <div className="guides-length" role="group" aria-label="Trip type">
          {kinds.map((k) => (
            <button
              key={k.key}
              type="button"
              className="chip"
              aria-pressed={kind === k.key}
              onClick={() => setKind(k.key)}
            >
              {k.label}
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
          {shown.map((g) => {
            const route = guideRoute(g);
            const countries = new Set(route.map((r) => r.country)).size;
            return (
              <li key={g.slug}>
                <Link className="guide-card" to={`/guides/${g.slug}`}>
                  <span className="guide-card-photo">
                    <img
                      src={guidePhoto(g)}
                      title={g.photo ? photoCredit(g.photo) : 'Photo: Wikipedia'}
                      alt=""
                      aria-hidden="true"
                      width="480"
                      height="320"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
                    />
                    <span className="guide-card-days">
                      {g.days} {g.days === 1 ? 'day' : 'days'}
                      {countries > 1 ? ` · ${countries} countries` : ''}
                    </span>
                  </span>
                  <span className="guide-card-body">
                    <strong>{g.title}</strong>
                    <span
                      className="guide-route"
                      aria-label={route.map((r) => r.city).join(' to ')}
                    >
                      {route.map((r, i) => {
                        const leg = g.legs?.[i - 1];
                        return (
                          <Fragment key={r.city}>
                            {i > 0 ? (
                              <span
                                className="guide-route-leg"
                                title={leg ? `By ${LEG_NAME[leg.by]}, ${leg.time}` : undefined}
                              >
                                {leg ? <Glyph name={LEG_ICON[leg.by]} /> : '→'}
                              </span>
                            ) : null}
                            <span className="guide-route-city">
                              {r.city}
                              {route.length > 1 ? <small>{r.days}d</small> : null}
                            </span>
                          </Fragment>
                        );
                      })}
                    </span>
                    <span className="guide-card-stops">
                      <Glyph name="pin" />
                      {guideCountries(g)}
                    </span>
                    <span className="guide-card-cost">
                      About {guideCost(g)} for sights and meals (estimate)
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="guides-empty">
          No guide for that yet. <Link to="/plan">Plan your own trip</Link> to any city instead.
        </p>
      )}
    </section>
  );
}
