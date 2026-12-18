import type { Destination } from '../trips';

export type CityStop = { text: string; days: number; destination?: Destination };

/** Further cities on one trip, in order, each with how many of the days it gets. */
export function CityStops({
  stops,
  total,
  first,
  error,
  onChange,
}: {
  stops: CityStop[];
  total: number;
  first: string;
  error?: string;
  onChange: (stops: CityStop[]) => void;
}) {
  const used = stops.reduce((n, s) => n + s.days, 0);
  const firstDays = total - used;
  const set = (i: number, change: Partial<CityStop>) =>
    onChange(stops.map((s, n) => (n === i ? { ...s, ...change } : s)));
  return (
    <fieldset className="city-stops" aria-describedby={error ? 'cities-error' : undefined}>
      <legend>More cities on this trip</legend>
      {stops.map((stop, i) => {
        // Each city keeps at least one day for the first city and the others.
        const most = Math.max(1, total - 1 - (used - stop.days));
        return (
          <div className="city-stop" key={i}>
            <div className="field">
              <label htmlFor={`city-${i}`}>City {i + 2}</label>
              <input
                id={`city-${i}`}
                value={stop.text}
                maxLength={150}
                placeholder="e.g. Florence, Italy"
                autoComplete="off"
                onChange={(e) => set(i, { text: e.target.value, destination: undefined })}
              />
            </div>
            <div className="field city-days">
              <label htmlFor={`city-days-${i}`}>Days there</label>
              <select
                id={`city-days-${i}`}
                value={stop.days}
                onChange={(e) => set(i, { days: Number(e.target.value) })}
              >
                {Array.from({ length: Math.max(most, stop.days) }, (_, n) => n + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'day' : 'days'}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="text-button city-remove"
              onClick={() => onChange(stops.filter((_, n) => n !== i))}
              aria-label={`Remove city ${i + 2}`}
            >
              Remove
            </button>
          </div>
        );
      })}
      {error ? (
        <p className="field-error" id="cities-error">
          {error}
        </p>
      ) : null}
      {stops.length && total > 0 ? (
        <p className="city-split">
          {[
            `${first || 'First city'}: ${Math.max(firstDays, 0)} ${firstDays === 1 ? 'day' : 'days'}`,
            ...stops.map(
              (s) =>
                `${s.text.split(',')[0] || `City ${stops.indexOf(s) + 2}`}: ${s.days} ${s.days === 1 ? 'day' : 'days'}`,
            ),
          ].join(' → ')}
          . The day you change city includes the journey.
        </p>
      ) : null}
      {stops.length < 3 ? (
        <button
          type="button"
          className="button secondary add-city"
          disabled={total > 0 && firstDays <= 1}
          onClick={() => onChange([...stops, { text: '', days: 1 }])}
        >
          + Add another city
        </button>
      ) : null}
    </fieldset>
  );
}
