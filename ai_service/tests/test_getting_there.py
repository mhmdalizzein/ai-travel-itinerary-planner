import pytest

from ai_service import getting_there as gt
from ai_service.getting_there import GettingThere, getting_there

CITIES = {
    "Rome": {
        "city_name": "Rome",
        "country_code": "IT",
        "country_name": "Italy",
        "latitude": 41.8933,
        "longitude": 12.4829,
    },
    "Beirut": {
        "city_name": "Beirut",
        "country_code": "LB",
        "country_name": "Lebanon",
        "latitude": 33.8933,
        "longitude": 35.5016,
    },
    "Tripoli": {
        "city_name": "Tripoli",
        "country_code": "LB",
        "country_name": "Lebanon",
        "latitude": 34.4367,
        "longitude": 35.8497,
    },
    "Milan": {
        "city_name": "Milan",
        "country_code": "IT",
        "country_name": "Italy",
        "latitude": 45.4643,
        "longitude": 9.1895,
    },
    "London": {
        "city_name": "London",
        "country_code": "GB",
        "country_name": "United Kingdom",
        "latitude": 51.5072,
        "longitude": -0.1276,
    },
}


def trip(city, cc, lat, lon, currency="EUR"):
    return {
        "details": {
            "destination": {
                "city_name": city,
                "country_code": cc,
                "latitude": lat,
                "longitude": lon,
            },
            "start_date": "2027-04-12",
            "end_date": "2027-04-14",
            "currency_code": currency,
        }
    }


@pytest.fixture(autouse=True)
def known_cities(monkeypatch):
    monkeypatch.setattr(gt, "resolve_city", lambda query, client=None: CITIES[query])


def options(origin, plan):
    return getting_there(GettingThere(origin=origin, plan=plan))


def test_a_short_trip_in_the_same_country_gets_a_taxi_range_and_buses_not_flights():
    result = options("Tripoli", trip("Dekwaneh", "LB", 33.8833, 35.5333, "USD"))
    modes = [o["mode"] for o in result["options"]]
    assert modes == ["taxi", "bus_train"] and result["same_country"]
    price = result["options"][0]["price"]
    assert price["currency"] == "USD" and 0 < price["low"] < price["high"]
    assert "Estimate" in price["basis"] and "taxi app" in price["basis"]
    assert result["options"][1]["link"].startswith("https://www.rome2rio.com/map/")


def test_another_country_far_away_puts_flights_first_with_live_fare_links_and_no_price():
    result = options("Beirut", trip("Rome", "IT", 41.8933, 12.4829))
    flight = result["options"][0]
    assert [o["mode"] for o in result["options"]] == ["flight"]
    assert flight["price"] is None  # fares are never invented
    assert flight["title"] == "Fly Beirut → Rome"
    assert flight["airports"].startswith("BEY") and "DAM" not in flight["airports"]
    assert flight["link"].startswith("https://www.google.com/travel/flights?")
    assert "/bey/" in flight["second_link"] and "/270412/270414/" in flight["second_link"]


def test_no_taxi_across_the_channel():
    result = options("London", trip("Paris", "FR", 48.8566, 2.3522))
    assert "taxi" not in [o["mode"] for o in result["options"]]


def test_a_medium_domestic_trip_offers_trains_and_a_flight():
    modes = [o["mode"] for o in options("Milan", trip("Rome", "IT", 41.8933, 12.4829))["options"]]
    assert modes == ["bus_train", "flight"]


def test_starting_in_the_destination_needs_no_journey():
    result = options("Beirut", trip("Beirut", "LB", 33.8938, 35.5018))
    assert result["options"] == [] and "already there" in result["message"]


def test_a_trip_through_several_cities_flies_one_way_and_home_from_the_last():
    plan = trip("Rome", "IT", 41.8933, 12.4829)
    plan["days"] = [{}, {}, {}]
    milan = {**CITIES["Milan"], "destination_id": 5}
    plan["planning"] = {"preferences": {"cities": [{"destination": milan, "days": 1}]}}
    result = options("Beirut", plan)
    out = result["options"][0]
    assert out["link"].endswith("2027-04-12+one+way")
    assert out["second_link"].endswith("/270412/")
    home = result["home"]
    assert home["from"] == "Milan"
    back = home["options"][0]
    assert back["title"] == "Fly Milan → Beirut"
    assert "2027-04-14+one+way" in back["link"] and back["second_link"].endswith("/270414/")


def test_a_one_city_trip_has_no_separate_way_home():
    assert options("Beirut", trip("Rome", "IT", 41.8933, 12.4829))["home"] is None


def test_living_in_the_first_city_still_shows_the_way_home_from_the_last():
    plan = trip("Rome", "IT", 41.8933, 12.4829)
    plan["days"] = [{}, {}, {}]
    milan = {**CITIES["Milan"], "destination_id": 5}
    plan["planning"] = {"preferences": {"cities": [{"destination": milan, "days": 1}]}}
    result = options("Rome", plan)
    assert result["options"] == [] and "already there" in result["message"]
    assert result["home"]["from"] == "Milan"
    assert result["home"]["options"]


def test_a_country_alone_flies_from_its_main_airports_without_asking_for_a_city(monkeypatch):
    asked = {}

    def fares(froms, tos, start, end, currency):
        asked["froms"] = froms
        return None

    monkeypatch.setattr("ai_service.live_prices.flight_fares", fares)
    result = options("syria", trip("London", "GB", 51.5072, -0.1276))
    assert result["origin"] == "Syria"
    assert [o["mode"] for o in result["options"]] == ["flight"]  # no taxi from a whole country
    assert set(asked["froms"]) == {"ALP", "DAM"}
    assert result["options"][0]["title"] == "Fly Syria → London"


def test_typing_a_country_lists_its_main_airports():
    from ai_service.airports import search_airports

    assert {a["code"] for a in search_airports("syria")} == {"ALP", "DAM"}
    assert search_airports("Beirut")[0]["code"] == "BEY"
