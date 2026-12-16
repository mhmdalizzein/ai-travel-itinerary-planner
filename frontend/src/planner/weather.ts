import { useEffect, useState } from 'react';
import { request } from '../api';

export type WeatherDay = {
  date: string;
  condition: string;
  high_c: number;
  low_c: number;
  rain_chance?: number;
  rain_mm?: number;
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

export function weatherLine(weather: TripWeather, day: WeatherDay) {
  const rain =
    day.rain_chance !== undefined
      ? `${day.rain_chance}% chance of rain`
      : day.rain_mm
        ? `${day.rain_mm} mm rain`
        : 'no rain';
  const summary = `${day.condition} · ${day.high_c}° / ${day.low_c}° · ${rain}`;
  return weather.kind === 'forecast'
    ? `Forecast: ${summary}`
    : `On this date in ${weather.observed_year}: ${summary}`;
}
