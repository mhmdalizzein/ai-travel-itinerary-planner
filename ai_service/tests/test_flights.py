import copy
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from ai_service.app import create_app
from ai_service.flights import FlightSearch, parse_offers, ready, search
from ai_service.providers import ProviderError


@pytest.fixture
def query():
    depart = datetime.now(timezone.utc).date() + timedelta(days=10)
    return FlightSearch(
        origin="BEY",
        destination="ROM",
        departure_date=depart,
        return_date=None,
        adults=2,
        currency="EUR",
        non_stop=True,
    )


@pytest.fixture
def offer(query):
    return {
        "data": [
            {
                "live_mode": True,
                "total_amount": "240.50",
                "total_currency": "EUR",
                "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=20)).isoformat(),
                "passengers": [{"type": "adult"}, {"type": "adult"}],
                "slices": [
                    {
                        "segments": [
                            {
                                "origin": {"iata_code": "BEY"},
                                "destination": {"iata_code": "FCO"},
                                "departing_at": f"{query.departure_date}T09:00:00",
                                "arriving_at": f"{query.departure_date}T11:00:00",
                                "marketing_carrier": {"iata_code": "ME"},
                                "operating_carrier": {"name": "Middle East Airlines"},
                                "marketing_carrier_flight_number": "231",
                            }
                        ]
                    }
                ],
            }
        ]
    }


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setenv("FLIGHTS_ENABLED", "1")
    monkeypatch.setenv("DUFFEL_ACCESS_TOKEN", "duffel_live_mock_fixture_only")


def test_disabled_or_test_search_never_calls_a_provider(query, monkeypatch):
    monkeypatch.delenv("FLIGHTS_ENABLED", raising=False)
    assert not ready()
    with pytest.raises(ProviderError, match="not connected"):
        search(query)
    monkeypatch.setenv("FLIGHTS_ENABLED", "1")
    monkeypatch.setenv("DUFFEL_ACCESS_TOKEN", "duffel_test_mock_fixture_only")
    assert not ready()


def test_production_search_maps_live_offers_without_booking(query, offer, configured):
    calls = []

    def handler(req):
        calls.append(req)
        assert req.url.host == "api.duffel.com"
        assert req.headers["Authorization"] == "Bearer duffel_live_mock_fixture_only"
        assert req.headers["Duffel-Version"] == "v2"
        if req.method == "POST":
            body = json.loads(req.content)["data"]
            assert len(body["passengers"]) == 2 and body["max_connections"] == 0
            assert req.url.params["return_offers"] == "false"
            return httpx.Response(201, json={"data": {"id": "orq_fixture", "live_mode": True}})
        assert req.url.path == "/air/offers" and req.url.params["limit"] == "5"
        return httpx.Response(200, json=offer)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        result = search(query, client)
    assert result["live"] and result["source"] == "Duffel"
    assert (
        result["offers"][0]["amount"] == "240.50"
        and result["offers"][0]["journeys"][0][0]["operator"] == "Middle East Airlines"
    )
    assert len(calls) == 2 and result["checked_at"]


@pytest.mark.parametrize(
    "mutation",
    [
        "currency",
        "price",
        "airports",
        "date",
        "stops",
        "test-mode",
        "redirect",
        "timeout",
        "expired",
        "passengers",
        "operator",
    ],
)
def test_bad_or_failed_results_are_sanitized(query, offer, configured, mutation):
    raw = copy.deepcopy(offer)
    item = raw["data"][0]
    segment = item["slices"][0]["segments"][0]
    if mutation == "currency":
        item["total_currency"] = "not currency"
    if mutation == "price":
        item["total_amount"] = "NaN"
    if mutation == "airports":
        segment["destination"]["iata_code"] = "LHR"
    if mutation == "date":
        segment["departing_at"] = "2000-01-01T09:00:00"
    if mutation == "stops":
        item["slices"][0]["segments"] *= 2
    if mutation == "expired":
        item["expires_at"] = "2000-01-01T09:00:00Z"
    if mutation == "passengers":
        item["passengers"] = []
    if mutation == "operator":
        segment["operating_carrier"]["name"] = ""

    def handler(req):
        if mutation == "timeout":
            raise httpx.ReadTimeout("private-token", request=req)
        if mutation == "redirect":
            return httpx.Response(302, headers={"Location": "https://untrusted.example"})
        if req.method == "POST":
            return httpx.Response(
                201, json={"data": {"id": "orq_fixture", "live_mode": mutation != "test-mode"}}
            )
        return httpx.Response(200, json=raw)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ProviderError) as caught:
            search(query, client)
    assert "private" not in str(caught.value)


def test_offer_currency_is_not_silently_converted_to_the_trip_budget_currency(query, offer):
    offer["data"][0]["total_currency"] = "GBP"
    assert parse_offers(offer, query)[0]["currency"] == "GBP"


def test_no_offers_and_private_auth(query):
    assert parse_offers({"data": []}, query) == []
    client = TestClient(create_app("private-test-service-token-at-least-32-characters"))
    assert client.get("/v1/flights/status").status_code == 401


@pytest.mark.parametrize(
    "field,value",
    [
        ("adults", 0),
        ("origin", "https://evil"),
        ("departure_date", "2000-01-01"),
        ("return_date", "2000-01-01"),
        ("currency", "BAD"),
    ],
)
def test_invalid_requests_are_rejected(query, field, value):
    data = query.model_dump()
    data[field] = value
    with pytest.raises(ValidationError):
        FlightSearch.model_validate(data)
