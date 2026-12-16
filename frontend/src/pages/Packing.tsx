import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { usePlanner } from '../planner/context';
import { PlanLayout } from '../planner/PlanLayout';
import { EmptyPlan } from '../planner/EmptyPlan';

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

function PackingList() {
  const { plan } = usePlanner();
  const { post } = useAuth();
  const send = useRef(post);
  send.current = post;
  const [packing, setPacking] = useState<Packing | null>(null);
  const [error, setError] = useState('');
  const { ticked, toggle } = useTicks(plan!.id);
  useEffect(() => {
    const abort = new AbortController();
    setPacking(null);
    setError('');
    send
      .current<Packing>('/packing', { plan }, abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return;
        if (!Array.isArray(result?.groups)) throw new Error('The packing list could not be read.');
        setPacking(result);
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          setError(e instanceof Error ? e.message : 'The packing list is unavailable right now.');
      });
    return () => abort.abort();
    // The list follows the trip as it changes.
  }, [plan]);
  const total = packing?.groups.reduce((sum, g) => sum + g.items.length, 0) ?? 0;
  const done =
    packing?.groups.flatMap((g) => g.items).filter((i) => ticked.includes(i.text)).length ?? 0;
  return (
    <PlanLayout section="packing">
      <section className="flight-search packing" aria-labelledby="packing-title">
        <h2 id="packing-title">Packing list</h2>
        {packing ? (
          <p>
            {done} of {total} packed ·{' '}
            {packing.weather
              ? packing.weather.kind === 'forecast'
                ? 'based on the forecast'
                : `based on the weather on these dates in ${packing.weather.observed_year}`
              : 'weather unavailable, so check before you go'}
            {packing.mode === 'ai' ? ' · with AI suggestions' : ''}
          </p>
        ) : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {!packing && !error ? (
          <p className="map-loading" role="status">
            Making your list…
          </p>
        ) : null}
        {packing?.groups.map((group) => (
          <fieldset className="packing-group" key={group.title}>
            <legend>{group.title}</legend>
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
          </fieldset>
        ))}
      </section>
    </PlanLayout>
  );
}
