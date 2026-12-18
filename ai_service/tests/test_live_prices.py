"""Real fares and hotel prices from Google (via SerpApi): shown as found, never invented."""

import datetime

import httpx
import pytest

from ai_service import live_prices
from ai_service.flights import FlightSearch, google_search

LATER = (datetime.date.today() + datetime.timedelta(days=120)).isoformat()
BACK = (datetime.date.today() + datetime.timedelta(days=122)).isoformat()

FLIGHTS = {
    "search_metadata": {"google_flights_url": "https://www.google.com/travel/flights?x=1"},
    "best_flights": [
        {
            "price": 780,
            "total_duration": 455,
            "layovers": [{"id": "CDG", "duration": 70}],
            "flights": [
                {
                    "airline": "Air France",
                    "flight_number": "AF 565",
                    "departure_airport": {"id": "BEY", "time": f"{LATER} 16:05"},
                    "arrival_airport": {"id": "CDG", "time": f"{LATER} 19:45"},
                },
                {
                    "airline": "Air France",
                    "flight_number": "AF 1266",
                    "departure_airport": {"id": "CDG", "time": f"{LATER} 20:55"},
                    "arrival_airport": {"id": "FLR", "time": f"{LATER} 22:40"},
                },
            ],
        }
    ],
    "other_flights": [
        {
            "price": 1210,
            "total_duration": 230,
            "layovers": [],
            "flights": [
                {
                    "airline": "ITA Airways",
                    "flight_number": "AZ 827",
                    "departure_airport": {"id": "BEY", "time": f"{LATER} 09:00"},
                    "arrival_airport": {"id": "FCO", "time": f"{LATER} 11:50"},
                }
            ],
        },
        {"price": "not a number", "flights": []},
    ],
}
HOTEL = {
    "search_metadata": {"google_hotels_url": "https://www.google.com/travel/search?q=Regency"},
    "type": "hotel",
    "name": "Hotel Regency",
    "rate_per_night": {"extracted_lowest": 471},
    "total_rate": {"extracted_lowest": 942},
}


@pytest.fixture
def serp(monkeypatch):
    monkeypatch.setenv("SERPAPI_API_KEY", "test-key")
    calls = []

    def answer(params, client=None, asked=False):
        calls.append(params)
        return {"google_flights": FLIGHTS, "google_hotels": HOTEL}[params["engine"]]

    monkeypatch.setattr(live_prices, "_search", answer)
    return calls


def test_round_trip_fares_cheapest_and_quickest_first(serp):
    fares = live_prices.flight_fares(["BEY"], ["FLR", "PSA"], LATER, BACK)
    assert serp[0]["departure_id"] == "BEY" and serp[0]["arrival_id"] == "FLR,PSA"
    assert serp[0]["return_date"] == BACK and serp[0]["type"] == "1"
    cheapest, quickest = fares["offers"]
    assert (cheapest["price"], cheapest["stops"], cheapest["via"]) == ("780.00", 1, ["CDG"])
    assert cheapest["airlines"] == ["Air France"] and cheapest["flights"] == ["AF 565", "AF 1266"]
    assert (cheapest["depart"], cheapest["arrive"]) == ("16:05", "22:40")
    assert quickest["stops"] == 0 and quickest["price"] == "1210.00"
    assert fares["round_trip"] and fares["link"].startswith("https://www.google.com/travel/")


def test_no_fares_for_past_dates_or_without_a_key(serp, monkeypatch):
    assert live_prices.flight_fares(["BEY"], ["FLR"], "2020-01-01") is None
    monkeypatch.delenv("SERPAPI_API_KEY")
    monkeypatch.undo()
    assert live_prices.enabled() is False


def test_the_hotel_price_is_for_the_trip_nights(serp):
    price = live_prices.hotel_price("Hotel Regency", "Florence", LATER, BACK)
    assert serp[0]["check_in_date"] == LATER and serp[0]["check_out_date"] == BACK
    assert (price["per_night"], price["total"], price["nights"]) == ("471.00", "942.00", 2)
    assert price["source"] == "Google Hotels"


def test_a_list_without_this_hotel_gives_no_price(monkeypatch):
    monkeypatch.setenv("SERPAPI_API_KEY", "test-key")
    monkeypatch.setattr(
        live_prices,
        "_search",
        lambda params, client=None, asked=False: {
            "properties": [{"name": "Another Inn", "rate_per_night": {"extracted_lowest": 90}}]
        },
    )
    assert live_prices.hotel_price("Hotel Regency", "Florence", LATER, BACK) is None


def test_searches_are_kept_for_a_day_and_failures_are_not(monkeypatch):
    monkeypatch.setenv("SERPAPI_API_KEY", "test-key")
    asked = []

    def handler(request):
        if "account.json" in str(request.url):
            return httpx.Response(200, json={"total_searches_left": 200})
        asked.append(str(request.url))
        if "fail" in str(request.url):
            return httpx.Response(200, json={"error": "Your account has run out of searches."})
        return httpx.Response(200, json=HOTEL)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    assert live_prices._search({"engine": "google_hotels", "q": "a"}, client) == HOTEL
    assert live_prices._search({"engine": "google_hotels", "q": "a"}, client) == HOTEL
    assert len(asked) == 1  # the second came from the day's cache
    assert live_prices._search({"engine": "google_hotels", "q": "fail"}, client) is None
    assert live_prices._search({"engine": "google_hotels", "q": "fail"}, client) is None
    assert len(asked) == 3  # a failure is tried again, never kept


def test_flights_tab_search_returns_google_offers(serp):
    body = FlightSearch(
        origin="BEY",
        destination="FLR",
        departure_date=LATER,
        return_date=BACK,
        adults=2,
        currency="USD",
        non_stop=True,
    )
    result = google_search(body)
    assert serp[0]["adults"] == "2" and serp[0]["stops"] == "1"
    assert result["source"] == "Google Flights" and result["round_trip"] is True
    assert [o["amount"] for o in result["offers"]] == ["780.00", "1210.00"]
    leg = result["offers"][0]["journeys"][0][0]
    assert leg == {
        "from": "BEY",
        "to": "CDG",
        "departure": f"{LATER}T16:05",
        "arrival": f"{LATER}T19:45",
        "carrier": "Air France",
        "operator": "Air France",
        "number": "AF 565",
    }


def test_a_hotel_far_from_the_chosen_one_gives_no_price(monkeypatch):
    monkeypatch.setenv("SERPAPI_API_KEY", "test-key")
    found = {**HOTEL, "gps_coordinates": {"latitude": 43.77, "longitude": 11.25}}
    monkeypatch.setattr(live_prices, "_search", lambda params, client=None, asked=False: found)
    assert live_prices.hotel_price(
        "Hotel Regency", "Florence", LATER, BACK, near=(43.7705, 11.2502)
    )
    assert (
        live_prices.hotel_price("Hotel Regency", "Florence", LATER, BACK, near=(43.80, 11.30))
        is None
    )


def test_a_differently_named_hotel_down_the_street_gives_no_price(monkeypatch):
    monkeypatch.setenv("SERPAPI_API_KEY", "test-key")
    other = {
        "properties": [
            {
                "name": "Albergo Bellavista",
                "gps_coordinates": {"latitude": 43.7725, "longitude": 11.2502},
                "rate_per_night": {"extracted_lowest": 90},
            }
        ]
    }
    monkeypatch.setattr(live_prices, "_search", lambda params, client=None, asked=False: other)
    assert (
        live_prices.hotel_price("Hotel Regency", "Florence", LATER, BACK, near=(43.7705, 11.2502))
        is None
    )
