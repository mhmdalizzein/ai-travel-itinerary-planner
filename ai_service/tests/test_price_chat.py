"""Chat questions about cheaper or faster flights and cheaper or closer hotels."""

import pytest

from ai_service import getting_there, hotels, live_prices, price_chat
from ai_service.price_chat import PriceAsk, answer

PLAN = {
    "details": {"currency_code": "USD", "start_date": "2027-05-10", "end_date": "2027-05-12"},
    "planning": {"preferences": {"origin": "Beirut, Lebanon"}},
    "days": [],
}


def offer(price, stops, minutes, depart="08:00", airline="MEA", number="ME 211"):
    return {
        "price": f"{price:.2f}",
        "currency": "USD",
        "airlines": [airline],
        "stops": stops,
        "via": ["IST"] if stops else [],
        "minutes": minutes,
        "depart": depart,
        "arrive": "12:00",
        "arrive_day": "2027-05-10",
        "from": "BEY",
        "to": "CDG",
        "flights": [number],
    }


CHEAP = offer(262, 1, 475, "04:05", "TAROM", "RO 168")
DIRECT = offer(697, 0, 280, "07:55")
MIDDLE = offer(396, 1, 420, "15:35", "AJet", "VF 262")


@pytest.fixture
def fares(monkeypatch):
    city = {"city_name": "Beirut", "country_code": "LB"}
    airports = ([{"code": "BEY"}], [{"code": "CDG"}, {"code": "ORY"}])
    monkeypatch.setattr(
        getting_there,
        "trip_journey",
        lambda plan, text, client=None: (
            city,
            {"city_name": "Paris"},
            airports,
            "2027-05-10",
            "2027-05-12",
        ),
    )
    monkeypatch.setattr(live_prices, "used_up", lambda asked=False, client=None: False)
    asked = []

    def offers(froms, tos, start, end, currency, client=None, asked_flag=False, **kw):
        asked.append((froms, tos, start, end))
        return {"offers": [CHEAP, MIDDLE, DIRECT], "round_trip": True, "link": "", "checked": ""}

    monkeypatch.setattr(live_prices, "flight_offers", lambda *a, **k: offers(*a[:5]))
    return asked


def ask(message, plan=PLAN):
    return answer(PriceAsk(plan=plan, message=message, day_number=1))


def test_the_cheapest_flight_is_said_to_be_the_cheapest(fares):
    reply = ask("Find a cheaper flight")
    assert "USD 262 on TAROM (RO 168)" in reply["message"]
    assert "already the cheapest" in reply["message"]
    # The same search as the Getting there box: both nearest airports, the trip's dates.
    assert fares == [(["BEY"], ["CDG", "ORY"], "2027-05-10", "2027-05-12")]


def test_a_faster_flight_is_found(fares):
    reply = ask("is there a faster flight?")
    assert "USD 697 on MEA" in reply["message"] and "already the fastest" in reply["message"]


def test_constraints_find_a_match_or_say_none_matches(fares):
    assert "Found the cheapest flight (direct)" in ask("direct flight please, find one")["message"]
    afternoon = ask("a cheaper flight in the afternoon")["message"]
    assert "USD 396 on AJet" in afternoon
    none = ask("direct flight under 300")["message"]
    assert none.startswith("No flight on Google Flights matches direct and at most USD 300")


def test_no_departure_city_asks_for_it(fares):
    reply = ask("Find a cheaper flight", {**PLAN, "planning": {"preferences": {}}})
    assert "where you're travelling from" in reply["message"]


@pytest.fixture
def stays(monkeypatch):
    stay = {
        "label": "Hôtel Louvre Bon Enfants ★★★, Paris",
        "latitude": 48.8628,
        "longitude": 2.3382,
    }
    monkeypatch.setattr(
        price_chat,
        "_city_of",
        lambda plan, day: (
            {},
            {"city_name": "Paris", "country_code": "FR", "latitude": 48.857, "longitude": 2.352},
            stay,
        ),
    )
    monkeypatch.setattr(hotels, "stay_nights", lambda plan, part: ("2027-05-10", "2027-05-12"))
    monkeypatch.setattr(live_prices, "used_up", lambda asked=False, client=None: False)
    monkeypatch.setattr(
        live_prices,
        "hotel_price",
        lambda *a, **k: {"per_night": "301.00", "total": "603.00", "nights": 2},
    )
    searched = []

    def listed(query, check_in, check_out, currency, client=None, cheapest=False, max_price=None):
        searched.append((query, cheapest, max_price))
        return {
            "hotels": [
                {
                    "name": "Hôtel Ducs de Bourgogne",
                    "latitude": 48.8617,
                    "longitude": 2.3437,
                    "per_night": "189.00",
                    "total": "378.00",
                    "nights": 2,
                    "currency": "USD",
                    "stars": 3,
                    "rating": 4.2,
                },
                {
                    "name": "Far Away Inn",
                    "latitude": 48.90,
                    "longitude": 2.40,
                    "per_night": "90.00",
                    "total": "180.00",
                    "nights": 2,
                    "currency": "USD",
                    "stars": 2,
                    "rating": 3.9,
                },
            ],
            "link": "",
            "checked": "",
        }

    monkeypatch.setattr(live_prices, "hotel_list", listed)
    return searched


def test_a_cheaper_hotel_nearby_comes_as_a_change(stays):
    reply = ask("Find a cheaper hotel nearby")
    assert stays == [("hotels near Hôtel Louvre Bon Enfants, Paris", True, 300.0)]
    assert reply["message"].startswith("Found: Hôtel Ducs de Bourgogne ★★★: USD 378 for 2 nights")
    assert "USD 112 a night less than Hôtel Louvre Bon Enfants" in reply["message"]
    assert "Far Away Inn" not in reply["message"]  # too far from the current hotel
    assert reply["stay"]["label"] == "Hôtel Ducs de Bourgogne, Paris"


def test_poorly_rated_places_and_apartments_are_left_out(stays, monkeypatch):
    listed = live_prices.hotel_list

    def worse(*args, **kwargs):
        found = listed(*args, **kwargs)
        near = {"latitude": 48.8620, "longitude": 2.3400, "nights": 2, "currency": "USD"}
        found["hotels"] = [
            {
                **near,
                "name": "WS Louvre-Casanova",
                "per_night": "129.00",
                "total": "258.00",
                "stars": None,
                "rating": 2.8,
            },
            {
                **near,
                "name": "Apartments WS Louvre",
                "per_night": "150.00",
                "total": "300.00",
                "stars": None,
                "rating": 4.6,
            },
        ] + found["hotels"]
        return found

    monkeypatch.setattr(live_prices, "hotel_list", worse)
    reply = ask("Find a cheaper hotel nearby")
    assert reply["message"].startswith("Found: Hôtel Ducs de Bourgogne")


def test_a_hotel_closer_to_a_place(stays, monkeypatch):
    monkeypatch.setattr(
        price_chat,
        "resolve_stay",
        lambda query, destination, client=None: {"latitude": 48.8606, "longitude": 2.3443},
    )
    reply = ask("I want a hotel closer to the Louvre")
    assert stays[0][0] == "hotels near Louvre, Paris"
    assert "min walk from Louvre" in reply["message"] and reply["stay"]
    # Closer but dearer is said plainly.
    monkeypatch.setattr(
        live_prices,
        "hotel_price",
        lambda *a, **k: {"per_night": "150.00", "total": "300.00", "nights": 2},
    )
    assert "USD 39 a night more than" in ask("a hotel closer to the Louvre")["message"]


def test_nothing_closer_says_the_current_hotel_is_best(stays, monkeypatch):
    monkeypatch.setattr(
        price_chat,
        "resolve_stay",
        lambda query, destination, client=None: {"latitude": 48.8628, "longitude": 2.3382},
    )
    reply = ask("a hotel closer to the Palais Royal")
    assert reply["message"].startswith(
        "No hotel closer to Palais Royal than Hôtel Louvre Bon Enfants"
    )
    assert "stay" not in reply


def test_used_up_allowance_is_said_plainly(monkeypatch):
    monkeypatch.setattr(live_prices, "used_up", lambda asked=False, client=None: True)
    monkeypatch.setattr(
        getting_there,
        "trip_journey",
        lambda plan, text, client=None: ({}, {}, ([{"code": "BEY"}], [{"code": "CDG"}]), "", ""),
    )
    assert "used up" in ask("Find a cheaper flight")["message"]
