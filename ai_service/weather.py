"""Trip weather from Open-Meteo (free, no key).

Dates within the forecast window get the daily forecast. Later dates get what was
observed on the same calendar days last year, labelled as such, never as a forecast.
"""

import math
import time
from datetime import date, timedelta

import httpx
from pydantic import Field

from .geography import USER_AGENT
from .models import StrictModel
from .providers import ProviderError, response_json

FORECAST_DAYS = 15

# WMO weather interpretation codes grouped into a few plain words.
CONDITIONS = [
    ({0}, "Clear"),
    ({1, 2}, "Partly cloudy"),
    ({3}, "Cloudy"),
    ({45, 48}, "Fog"),
    ({51, 53, 55, 56, 57}, "Drizzle"),
    ({61, 63, 65, 66, 67, 80, 81, 82}, "Rain"),
    ({71, 73, 75, 77, 85, 86}, "Snow"),
    ({95, 96, 99}, "Thunderstorms"),
]


class WeatherQuery(StrictModel):
    destination_id: int | None = Field(default=None, ge=1)
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    timezone_name: str = Field(min_length=1, max_length=100)
    start_date: date
    end_date: date


def condition(code):
    for codes, label in CONDITIONS:
        if code in codes:
            return label
    return "Mixed"


def same_day_in(day, year):
    try:
        return day.replace(year=year)
    except ValueError:  # 29 February
        return day.replace(year=year, day=28)


# Recent answers, so reopening a trip's weather or packing list does not wait on the
# network again: forecasts for an hour, past-year (archive) weather for a day.
_CACHE: dict[tuple, tuple[float, dict]] = {}
_CACHE_SIZE = 256


def _cached(key):
    hit = _CACHE.get(key)
    if hit and hit[0] > time.monotonic():
        return hit[1]
    _CACHE.pop(key, None)
    return None


def _remember(key, raw, forecast):
    if len(_CACHE) >= _CACHE_SIZE:
        _CACHE.pop(next(iter(_CACHE)))
    _CACHE[key] = (time.monotonic() + (3600 if forecast else 86400), raw)


def trip_weather(latitude, longitude, timezone_name, start, end, client=None, today=None):
    today = today or date.today()
    if end < start or (end - start).days > 29:
        raise ValueError("Choose trip dates of up to 30 days.")
    if end < today:
        raise ValueError("Weather is shown for upcoming trips only.")
    forecast = start <= today + timedelta(days=FORECAST_DAYS)
    if forecast:
        first, last = max(start, today), min(end, today + timedelta(days=FORECAST_DAYS))
        url = "https://api.open-meteo.com/v1/forecast"
        rain = "precipitation_probability_max"
        query_first, query_last = first, last
    else:
        first, last = start, end
        url = "https://archive-api.open-meteo.com/v1/archive"
        rain = "precipitation_sum"
        # The most recent year whose dates are already in the archive (about 5 days' delay).
        year = start.year - 1
        while same_day_in(end, year + (end.year - start.year)) > today - timedelta(days=6):
            year -= 1
        query_first = same_day_in(start, year)
        query_last = same_day_in(end, year + (end.year - start.year))
    params = {
        "latitude": round(latitude, 4),
        "longitude": round(longitude, 4),
        "daily": f"weather_code,temperature_2m_max,temperature_2m_min,{rain}",
        "timezone": timezone_name,
        "start_date": query_first.isoformat(),
        "end_date": query_last.isoformat(),
    }
    owned = client is None
    # Only the service's own requests are cached; a caller's client is always asked.
    key = (url, *params.values()) if owned else None
    raw = _cached(key) if key else None
    if raw is None:
        if owned:
            client = httpx.Client(headers={"User-Agent": USER_AGENT})
        try:
            try:
                raw = response_json(
                    client.get(url, params=params, timeout=10, follow_redirects=False)
                )
            except httpx.HTTPError as error:
                raise ProviderError("Weather is unavailable right now.") from error
        finally:
            if owned:
                client.close()
        if key and isinstance(raw, dict):
            _remember(key, raw, forecast)
    daily = raw.get("daily")
    try:
        columns = [
            daily[k]
            for k in ["time", "weather_code", "temperature_2m_max", "temperature_2m_min", rain]
        ]
        if len({len(c) for c in columns}) != 1 or len(columns[0]) > 31:
            raise ValueError
    except (KeyError, TypeError, ValueError) as error:
        raise ProviderError("Weather is unavailable right now.") from error
    observed = {}
    for when, code, high, low, wet in zip(*columns):
        try:
            on = date.fromisoformat(when)
        except (TypeError, ValueError):
            continue
        values = [high, low, wet]
        if not isinstance(code, int) or any(
            not isinstance(v, (int, float)) or not math.isfinite(v) for v in values
        ):
            continue  # a missing day stays missing rather than being guessed
        if not -90 <= low <= high <= 70 or not 0 <= wet <= (100 if forecast else 1000):
            continue
        observed[on] = (code, high, low, wet)
    shift = 0 if forecast else start.year - query_first.year
    days = []
    trip_day = first
    while trip_day <= last:
        # Match by calendar date so 1 March is never reported as 29 February.
        key = trip_day if forecast else same_day_in(trip_day, trip_day.year - shift)
        if key in observed:
            code, high, low, wet = observed[key]
            days.append(
                {
                    "date": trip_day.isoformat(),
                    "condition": condition(code),
                    "high_c": round(high),
                    "low_c": round(low),
                    **({"rain_chance": round(wet)} if forecast else {"rain_mm": round(wet, 1)}),
                }
            )
        trip_day += timedelta(days=1)
    if not days:
        raise ProviderError("Weather is unavailable for these dates.")
    return {
        "kind": "forecast" if forecast else "past",
        **({} if forecast else {"observed_year": query_first.year}),
        "source": "Open-Meteo",
        "source_url": "https://open-meteo.com/",
        "days": days,
    }
