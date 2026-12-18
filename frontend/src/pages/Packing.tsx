import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';
import { tripCities } from '../planner/cities';

type Item = { text: string; reason: string };
type Packing = {
  groups: { title: string; items: Item[] }[];
  mode: 'ai' | 'rules';
  weather: { kind: 'forecast' | 'past'; observed_year?: number } | null;
};

function useTicks(planId: string) {
  const key = `packing:${planId}`;
  const [ticked, setTicked] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(saved) ? saved.filter((v) => typeof v === 'string') : [];
    } catch {
      return [];
    }
  });
  function toggle(text: string) {
    setTicked((current) => {
      const next = current.includes(text) ? current.filter((t) => t !== text) : [...current, text];
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Ticks stay for this visit when storage is unavailable. */
      }
      return next;
    });
  }
  return { ticked, toggle };
}

export function PackingPage() {
  const { plan } = usePlanner();
  if (!plan) return <EmptyPlan />;
  return <PackingList key={plan.id} />;
}

// Lists already made this visit, by trip content, so returning to the tab is instant.
const made = new Map<string, Packing>();

function PackingList() {
  const { plan } = usePlanner();
  // Saving only changes the version and time; the list follows what the trip contains.
  const content = JSON.stringify({ ...plan!, version: 0, saved_at: null });
  const current = useRef(plan);
  current.current = plan;
  const { post } = useAuth();
  const send = useRef(post);
  send.current = post;
  const [packing, setPacking] = useState<Packing | null>(() => made.get(content) ?? null);
  const [error, setError] = useState('');
  const { ticked, toggle } = useTicks(plan!.id);
  useEffect(() => {
    const known = made.get(content);
    setError('');
    if (known) {
      setPacking(known);
      return;
    }
    const abort = new AbortController();
    setPacking(null);
    send
      .current<Packing>('/packing', { plan: current.current }, abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return;
        if (!Array.isArray(result?.groups)) throw new Error('The packing list could not be read.');
        made.set(content, result);
        setPacking(result);
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          setError(e instanceof Error ? e.message : 'The packing list is unavailable right now.');
      });
    return () => abort.abort();
  }, [content]);
  const total = packing?.groups.reduce((sum, g) => sum + g.items.length, 0) ?? 0;
  const done =
    packing?.groups.flatMap((g) => g.items).filter((i) => ticked.includes(i.text)).length ?? 0;
  const share = total ? Math.round((done / total) * 100) : 0;
  const names = tripCities(plan!).map((c) => c.destination.city_name);
  const where =
    names.length > 1 ? ` in ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : '';
  return (
    <PlanLayout section="packing">
      <section className="flight-search packing" aria-labelledby="packing-title">
        <div className="packing-head">
          <h2 id="packing-title">Packing list</h2>
          {packing ? (
            <p>
              {packing.weather
                ? packing.weather.kind === 'forecast'
                  ? `Based on the forecast${where}`
                  : `Based on the weather${where} on these dates in ${packing.weather.observed_year}`
                : 'Weather unavailable, so check before you go'}
              {packing.mode === 'ai' ? ' · with AI suggestions' : ''}
            </p>
          ) : null}
        </div>
        {packing ? (
          <div className="packing-progress">
            <p>
              <strong>
                {done} of {total} packed
              </strong>
              {done === total && total ? <span> · all set</span> : null}
            </p>
            <span className="packing-meter" aria-hidden="true">
              <span style={{ width: `${share}%` }} />
            </span>
          </div>
        ) : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {!packing && !error ? (
          <div className="packing-loading">
            <p className="visually-hidden" role="status">
              Making your list…
            </p>
            {[0, 1].map((group) => (
              <div className="packing-group skeleton" key={group} aria-hidden="true">
                <span className="skeleton-line short" />
                {[0, 1, 2].map((row) => (
                  <span className="skeleton-line" key={row} />
                ))}
              </div>
            ))}
          </div>
        ) : null}
        {packing?.groups.map((group) => {
          const packed = group.items.filter((item) => ticked.includes(item.text)).length;
          return (
            <fieldset className="packing-group" key={group.title}>
              <legend>
                {group.title}
                <small>
                  {packed}/{group.items.length}
                </small>
              </legend>
              <div className="packing-items">
                {group.items.map((item) => (
                  <label className="packing-item" key={item.text}>
                    <input
                      type="checkbox"
                      checked={ticked.includes(item.text)}
                      onChange={() => toggle(item.text)}
                    />
                    <span>
                      <strong>{item.text}</strong>
                      {item.reason ? <small>{item.reason}</small> : null}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </section>
    </PlanLayout>
  );
}
