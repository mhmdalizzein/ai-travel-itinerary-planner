from datetime import date

import httpx
import pytest
from fastapi.testclient import TestClient

from ai_service.providers import ProviderError
from ai_service.weather import trip_weather

TODAY = date(2026, 12, 16)


def client(daily, seen=None):
    def handler(request):
        if seen is not None:
            seen.append(request)
        return httpx.Response(200, json={"daily": daily})

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_near_trips_use_the_forecast_from_today():
    seen = []
    daily = {
        "time": ["2026-12-16", "2026-12-17"],
        "weather_code": [0, 63],
        "temperature_2m_max": [14.4, 12.6],
        "temperature_2m_min": [6.2, 7.5],
        "precipitation_probability_max": [5, 80],
    }
    with client(daily, seen) as c:
        result = trip_weather(
            41.9, 12.5, "Europe/Rome", date(2026, 12, 14), date(2026, 12, 17), c, TODAY
        )
    assert result["kind"] == "forecast" and "observed_year" not in result
    assert result["days"] == [
        {"date": "2026-12-16", "condition": "Clear", "high_c": 14, "low_c": 6, "rain_chance": 5},
        {"date": "2026-12-17", "condition": "Rain", "high_c": 13, "low_c": 8, "rain_chance": 80},
    ]
    assert seen[0].url.host == "api.open-meteo.com"
    assert seen[0].url.params["start_date"] == "2026-12-16"


def test_later_trips_show_the_latest_recorded_year_by_calendar_date():
    seen = []
    daily = {
        "time": ["2026-02-28", "2026-03-01"],
        "weather_code": [3, 61],
        "temperature_2m_max": [18.0, 11.0],
        "temperature_2m_min": [9.0, 4.0],
        "precipitation_sum": [0.0, 7.25],
    }
    with client(daily, seen) as c:
        result = trip_weather(
            35.7, 139.7, "Asia/Tokyo", date(2028, 2, 28), date(2028, 3, 1), c, TODAY
        )
    assert result["kind"] == "past" and result["observed_year"] == 2026
    assert [(d["date"], d["high_c"]) for d in result["days"]] == [
        ("2028-02-28", 18),
        ("2028-02-29", 18),
        ("2028-03-01", 11),
    ]
    assert result["days"][2]["rain_mm"] == 7.2
    assert seen[0].url.host == "archive-api.open-meteo.com"
    assert seen[0].url.params["end_date"] == "2026-03-01"


def test_missing_or_impossible_values_are_dropped_not_guessed():
    daily = {
        "time": ["2026-12-16", "2026-12-17"],
        "weather_code": [0, 1],
        "temperature_2m_max": [None, 10.0],
        "temperature_2m_min": [5.0, 30.0],
        "precipitation_probability_max": [5, 10],
    }
    with client(daily) as c:
        with pytest.raises(ProviderError):
            trip_weather(41.9, 12.5, "Europe/Rome", TODAY, date(2026, 12, 17), c, TODAY)


@pytest.mark.parametrize(
    "start,end", [(date(2026, 12, 1), date(2026, 12, 3)), (date(2027, 1, 1), date(2027, 3, 1))]
)
def test_past_or_too_long_trips_are_refused(start, end):
    with pytest.raises(ValueError):
        trip_weather(41.9, 12.5, "Europe/Rome", start, end, client({}), TODAY)


def test_weather_endpoint_requires_the_service_token_and_centres_catalog_cities(monkeypatch):
    import ai_service.app as app_module

    seen = {}
    monkeypatch.setattr(
        app_module,
        "trip_weather",
        lambda lat, lon, *rest: seen.update(lat=lat, lon=lon) or {"kind": "forecast", "days": []},
    )
    token = "weather-private-test-service-token-with-more-than-32-characters"
    api = TestClient(app_module.create_app(token))
    body = {
        "destination_id": 6,
        "timezone_name": "Europe/Rome",
        "start_date": "2027-04-12",
        "end_date": "2027-04-14",
    }
    assert api.post("/v1/weather", json=body).status_code == 401
    assert api.post("/v1/weather", json=body, headers={"X-Service-Token": token}).status_code == 200
    assert 41.8 < seen["lat"] < 42.0
