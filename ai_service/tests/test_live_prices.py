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


def test_a_city_with_several_airports_is_searched_at_once_and_no_flights_is_an_answer(monkeypatch):
    monkeypatch.setenv("SERPAPI_API_KEY", "test-key")
    monkeypatch.setattr(live_prices, "searches_left", lambda client=None: 100)
    asked = []

    def handler(request):
        asked.append(dict(request.url.params))
        return httpx.Response(
            200, json={"error": "Google Flights hasn't returned any results for this query."}
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    body = FlightSearch(
        origin="ALP,DAM",
        destination="CIA,FCO",
        departure_date=LATER,
        return_date=BACK,
        adults=1,
        currency="USD",
        non_stop=False,
    )
    result = google_search(body, client)
    assert asked[0]["departure_id"] == "ALP,DAM" and asked[0]["arrival_id"] == "CIA,FCO"
    # Nothing on this route is said plainly, never as "could not be checked".
    assert result["offers"] == [] and result["source"] == "Google Flights"


def test_the_same_airport_on_both_sides_is_refused():
    with pytest.raises(ValueError):
        FlightSearch(
            origin="FCO",
            destination="CIA,FCO",
            departure_date=LATER,
            return_date=None,
            adults=1,
            currency="USD",
            non_stop=False,
        )


def _hotel(name, night, stars, rating, description="", kind="hotel"):
    return {
        "type": kind,
        "name": name,
        "description": description,
        "gps_coordinates": {"latitude": 41.9, "longitude": 12.49},
        "rate_per_night": {"extracted_lowest": night},
        "total_rate": {"extracted_lowest": night * 2 if night else None},
        "extracted_hotel_class": stars,
        "overall_rating": rating,
        "reviews": 100,
        "images": [{"thumbnail": "https://lh3.googleusercontent.com/p/abc"}],
        "link": "https://hotel.example/",
    }


def _trip():
    days = [
        (datetime.date.fromisoformat(LATER) + datetime.timedelta(days=n)).isoformat()
        for n in range(3)
    ]
    return {
        "details": {
            "destination": {"city_name": "Rome", "country_name": "Italy"},
            "start_date": days[0],
            "end_date": days[-1],
            "currency_code": "USD",
        },
        "days": [{"day_date": d, "activities": []} for d in days],
    }


def test_hotels_can_be_chosen_by_class_and_price_with_real_prices_only(monkeypatch):
    from ai_service.hotels import HotelBrowse, browse_hotels

    asked = []

    def answer(params, client=None, asked_flag=False, **kw):
        asked.append(params)
        return {
            "search_metadata": {"google_hotels_url": "https://www.google.com/travel/search?q=x"},
            "properties": [
                _hotel("Hotel Uno", 140, 4, 4.2),
                _hotel("Hostel Due", 30, 4, 4.8, "Bright dorms in a hostel"),
                _hotel("Seven Hills Camping", 24, 4, 3.0),
                _hotel("Hotel Tre", 95, 4, 4.6),
                _hotel("No Price Inn", None, 4, 4.0),
                _hotel("Hotel Quattro", 60, 3, 4.1),
            ],
        }

    monkeypatch.setattr(live_prices, "_search", answer)
    found = browse_hotels(HotelBrowse(plan=_trip(), stars=4, sort="price", max_price=150))
    assert [h["name"] for h in found["hotels"]] == ["Hotel Tre", "Hotel Uno"]
    assert found["hotels"][0]["per_night"] == "95.00"
    assert found["hotels"][0]["total"] == "190.00"
    assert found["hotels"][0]["photo"].startswith("https://lh3.googleusercontent.com/")
    assert found["nights"] == 2
    assert asked[0]["hotel_class"] == "4"
    assert asked[0]["max_price"] == "150"
    assert asked[0]["sort_by"] == "3"

    best = browse_hotels(HotelBrowse(plan=_trip(), sort="rating"))
    # Any class keeps hostels (they are real places to stay); a hotel with no price is never shown.
    assert [h["name"] for h in best["hotels"]][:2] == ["Hostel Due", "Hotel Tre"]
    assert "No Price Inn" not in [h["name"] for h in best["hotels"]]
    assert asked[1]["sort_by"] == "8" and "hotel_class" not in asked[1]


def test_a_day_trip_has_no_hotel_to_browse_and_a_failed_search_says_so(monkeypatch):
    from ai_service.hotels import HotelBrowse, browse_hotels
    from ai_service.providers import ProviderError

    day = _trip()
    day["days"] = day["days"][:1]
    day["details"]["end_date"] = day["details"]["start_date"]
    with pytest.raises(ValueError, match="no night"):
        browse_hotels(HotelBrowse(plan=day))
    monkeypatch.setattr(live_prices, "_search", lambda params, client=None, asked=False: None)
    with pytest.raises(ProviderError, match="could not be checked"):
        browse_hotels(HotelBrowse(plan=_trip()))
