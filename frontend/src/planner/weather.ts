import { useEffect, useState } from 'react';
import { request } from '../api';
import type { Plan } from './model';
import { tripCities } from './cities';

export type WeatherDay = {
  date: string;
  condition: string;
  high_c: number;
  low_c: number;
  rain_chance?: number;
  rain_mm?: number;
  /** For trips through several cities: whose weather this is, and how it was found. */
  city?: string;
  kind?: 'forecast' | 'past';
  observed_year?: number;
};
export type TripWeather = { kind: 'forecast' | 'past'; observed_year?: number; days: WeatherDay[] };

/** Weather for the trip dates; silently absent for past trips or when unavailable. */
export function useTripWeather(destinationId: number, start: string, end: string) {
  const [weather, setWeather] = useState<TripWeather | null>(null);
  useEffect(() => {
    setWeather(null);
    if (!destinationId || !start || !end) return;
    const abort = new AbortController();
    const query = new URLSearchParams({
      destination_id: String(destinationId),
      start_date: start,
      end_date: end,
    });
    request<TripWeather>(`/weather?${query}`, { signal: abort.signal })
      .then((result) => !abort.signal.aborted && setWeather(result))
      .catch(() => undefined);
    return () => abort.abort();
  }, [destinationId, start, end]);
  return weather;
}

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Weather for every day of a trip, each day from the city it is spent in. A city whose
 * weather is unavailable leaves its days out; the rest still show.
 */
export function usePlanWeather(plan: Plan | null) {
  const segments: { id: number; city: string; start: string; end: string }[] = [];
  if (plan?.details.start_date) {
    let offset = 0;
    for (const city of tripCities(plan)) {
      const days = Math.min(city.days, plan.days.length - offset);
      if (days > 0)
        segments.push({
          id: city.destination.destination_id,
          city: city.destination.city_name,
          start: addDays(plan.details.start_date, offset),
          end: addDays(plan.details.start_date, offset + days - 1),
        });
      offset += days;
    }
  }
  const key = JSON.stringify(segments);
  const [weather, setWeather] = useState<TripWeather | null>(null);
  useEffect(() => {
    setWeather(null);
    const parts: typeof segments = JSON.parse(key);
    if (!parts.length || parts.some((p) => !p.id)) return;
    const abort = new AbortController();
    Promise.all(
      parts.map((part) =>
        request<TripWeather>(
          `/weather?${new URLSearchParams({
            destination_id: String(part.id),
            start_date: part.start,
            end_date: part.end,
          })}`,
          { signal: abort.signal },
        )
          .then((found) =>
            found.days.map((day) => ({
              ...day,
              city: part.city,
              kind: found.kind,
              observed_year: found.observed_year,
            })),
          )
          .catch(() => [] as WeatherDay[]),
      ),
    ).then((lists) => {
      if (abort.signal.aborted) return;
      const days = lists.flat();
      if (!days.length) return;
      const past = days.find((d) => d.kind === 'past');
      setWeather({
        kind: past ? 'past' : 'forecast',
        observed_year: past?.observed_year,
        days,
      });
    });
    return () => abort.abort();
  }, [key]);
  return weather;
}

export function weatherLine(weather: TripWeather, day: WeatherDay) {
  const rain =
    day.rain_chance !== undefined
      ? `${day.rain_chance}% chance of rain`
      : day.rain_mm
        ? `${day.rain_mm} mm rain`
        : 'no rain';
  const summary = `${day.condition} · ${day.high_c}° / ${day.low_c}° · ${rain}`;
  const kind = day.kind ?? weather.kind;
  return kind === 'forecast'
    ? `Forecast: ${summary}`
    : `On this date in ${day.observed_year ?? weather.observed_year}: ${summary}`;
}
