"""How to get from where the traveller lives to the trip: taxi, bus/train or flights.

Prices are never invented. A taxi range is an estimate from the road distance and typical
metered rates in that country tier; buses, trains and flights link to live searches.
"""

import math
from datetime import date
from urllib.parse import quote, urlencode

from pydantic import Field

from .airports import airports_near, country_airports
from .geography import country_only, resolve_city
from .hotels import TO_EUR
from .models import StrictModel
from .planner import distance_km


class GettingThere(StrictModel):
    origin: str = Field(min_length=2, max_length=150)
    plan: dict


# Typical metered taxi rates, in EUR: (flag fall, per km). Rough tiers, not a fare quote.
TAXI_TIERS = {
    "high": (6.5, 3.2),
    "west": (4.0, 2.1),
    "mid": (3.0, 1.2),
    "low": (1.5, 0.55),
}
COUNTRY_TIER = {
    **dict.fromkeys(["CH", "NO", "DK", "IS", "LU", "LI", "MC"], "high"),
    **dict.fromkeys(
        [
            "GB",
            "IE",
            "FR",
            "DE",
            "NL",
            "BE",
            "AT",
            "SE",
            "FI",
            "US",
            "CA",
            "AU",
            "NZ",
            "JP",
            "SG",
            "IL",
            "IT",
            "QA",
            "KW",
        ],
        "west",
    ),
    **dict.fromkeys(
        [
            "ES",
            "PT",
            "GR",
            "CY",
            "MT",
            "CZ",
            "SK",
            "SI",
            "HR",
            "PL",
            "HU",
            "EE",
            "LV",
            "LT",
            "KR",
            "TW",
            "AE",
            "SA",
            "BH",
            "OM",
            "CL",
            "UY",
            "HK",
        ],
        "mid",
    ),
}
# Sea or a long way round: no taxi option across these, even if the map distance is short.
NO_ROAD = {frozenset(p) for p in [("GB", "FR"), ("ES", "MA"), ("IT", "TN"), ("GR", "TR")]}


def road_km(a, b):
    """Roads wind: the straight-line distance times a usual detour factor."""
    straight = distance_km(a, b)
    return straight * (1.25 if straight > 50 else 1.4)


def taxi(origin, destination, km, currency):
    tier = COUNTRY_TIER.get(origin["country_code"], "low")
    start, per_km = TAXI_TIERS[tier]
    mid_eur = start + per_km * km
    rate = TO_EUR.get(currency)
    if not rate:
        currency, rate = "USD", TO_EUR["USD"]
    low, high = (mid_eur * f / rate for f in (0.8, 1.25))
    step = 5 if high < 200 else 10
    minutes = km / (30 if km < 15 else 45 if km < 60 else 75) * 60 + 5
    crossing = origin["country_code"] != destination["country_code"]
    return {
        "mode": "taxi",
        "title": "Taxi or ride-hailing",
        "minutes": int(math.ceil(minutes / 5) * 5),
        "price": {
            "low": int(max(step, low // step * step)),
            "high": int(math.ceil(high / step) * step),
            "currency": currency,
            "basis": "Estimate from the road distance and typical metered rates"
            + ("; a border crossing adds time and paperwork" if crossing else "")
            + ". Confirm in a local taxi app.",
        },
    }


def ground_link(origin, destination):
    return {
        "mode": "bus_train",
        "title": "Bus or train",
        "minutes": None,
        "price": None,
        "link": "https://www.rome2rio.com/map/"
        + quote(f"{origin['city_name']}, {origin.get('country_name') or origin['country_code']}")
        + "/"
        + quote(f"{destination['city_name']}, {destination['country_code']}"),
        "link_label": "Compare buses and trains ↗",
    }


def origin_place(text, client=None):
    """Where the traveller leaves from. A country alone ("syria") is not a question: the search
    leaves from that country's main airports and finds the cheapest of them."""
    country = country_only(text)
    if not country:
        return resolve_city(text, client)
    code, name = country
    ports = country_airports(code)
    if not ports:
        raise ValueError(f"Which city in {name}? Type the city or town you are travelling from.")
    return {
        "city_name": name,
        "country_code": code,
        "country_name": name,
        "latitude": ports[0]["latitude"],
        "longitude": ports[0]["longitude"],
        "airports": ports,
    }


def airports_for(origin, destination):
    """(airports to leave from, airports to land at), nearest first, or None."""
    froms = origin.get("airports") or airports_near(
        origin["latitude"], origin["longitude"], radius_km=150, limit=3
    )
    tos = airports_near(destination["latitude"], destination["longitude"], radius_km=150, limit=3)
    # Fly from your own country's airport when there is one (Beirut, not Damascus).
    froms = [x for x in froms if x["country_code"] == origin["country_code"]] or froms
    tos = [x for x in tos if x["country_code"] == destination["country_code"]] or tos
    if not froms or not tos or froms[0]["code"] == tos[0]["code"]:
        return None
    return froms, tos


def trip_journey(plan, origin_text, client=None):
    """The flight the "Getting to" box prices: (from city, to city, airports, start, end)."""
    details = plan.get("details", {})
    dest = details.get("destination") or {}
    if dest.get("latitude") is None or dest.get("longitude") is None:
        raise ValueError("This trip's destination has no map position yet.")
    origin = origin_place(origin_text, client)
    destination = {
        "city_name": dest.get("city_name", ""),
        "country_code": dest.get("country_code", ""),
        "latitude": dest["latitude"],
        "longitude": dest["longitude"],
    }
    from .multi_city import city_of_day

    last = (city_of_day(plan) or [(dest,)])[-1][0] or dest
    several = last.get("city_name") != dest.get("city_name") and last.get("latitude") is not None
    pair = airports_for(origin, destination)
    start = details.get("start_date", "")
    return origin, destination, pair, start, "" if several else details.get("end_date", "")


def flights(origin, destination, details, one_way=False):
    pair = airports_for(origin, destination)
    if not pair:
        return None
    froms, tos = pair
    a, b = froms[0], tos[0]
    km = distance_km(a, b)
    start, end = details.get("start_date", ""), details.get("end_date", "")
    if one_way:
        end = ""
    # Searching by city covers every airport there (Fiumicino and Ciampino for Rome).
    google = "https://www.google.com/travel/flights?" + urlencode(
        {
            "q": f"Flights from {origin['city_name']} to {destination['city_name']} "
            + (f"on {start} one way" if one_way else f"on {start} through {end}")
        }
    )

    def compact(day):
        try:
            return date.fromisoformat(day).strftime("%y%m%d")
        except ValueError:
            return ""

    sky = (
        f"https://www.skyscanner.net/transport/flights/{a['code'].lower()}/{b['code'].lower()}/"
        f"{compact(start)}/" + (f"{compact(end)}/" if end else "")
    )
    from .live_prices import flight_fares

    # Real fares for these dates from Google Flights (free SerpApi key), else the links only.
    fares = flight_fares(
        [x["code"] for x in froms],
        [x["code"] for x in tos],
        start,
        end,
        details.get("currency_code", "USD"),
    )
    return {
        "mode": "flight",
        "fares": fares,
        "title": f"Fly {origin['city_name']} → {destination['city_name']}",
        "airports": f"{' / '.join(x['code'] for x in froms[:2])} → "
        f"{' / '.join(x['code'] for x in tos[:2])}",
        # Cruising time plus taxiing; a direct flight is assumed, so it is a lower bound.
        "minutes": int(math.ceil((km / 780 * 60 + 35) / 5) * 5),
        "price": None,
        "link": google,
        "link_label": "Live fares on Google Flights ↗",
        "second_link": sky,
        "second_label": "Skyscanner ↗",
    }


def _ways(origin, destination, details, currency, one_way=False):
    """Taxi, coach or train, and flight options between two places, best first."""
    km = road_km(origin, destination)
    same_country = origin["country_code"] == destination["country_code"]
    options = []
    road = (
        frozenset((origin["country_code"], destination["country_code"])) not in NO_ROAD
        and not origin.get("airports")
        and not destination.get("airports")
    )
    if road and km <= 450:
        options.append(taxi(origin, destination, km, currency))
    if road and 25 <= km <= 1500:
        options.append(ground_link(origin, destination))
    if km >= (350 if same_country else 150):
        flight = flights(origin, destination, details, one_way=one_way)
        if flight:
            options.insert(0 if km > 700 else len(options), flight)
    return options


def getting_there(body: GettingThere, client=None):
    details = body.plan.get("details", {})
    dest = details.get("destination") or {}
    if dest.get("latitude") is None or dest.get("longitude") is None:
        raise ValueError("This trip's destination has no map position yet.")
    origin = origin_place(body.origin, client)
    destination = {
        "city_name": dest.get("city_name", ""),
        "country_code": dest.get("country_code", ""),
        "latitude": dest["latitude"],
        "longitude": dest["longitude"],
    }
    km = road_km(origin, destination)
    currency = details.get("currency_code", "USD")
    same_country = origin["country_code"] == destination["country_code"]
    # A trip through several cities ends in another one: one way there, one way home.
    from .multi_city import city_of_day

    last = (city_of_day(body.plan) or [(dest,)])[-1][0] or dest
    several = last.get("city_name") != dest.get("city_name") and last.get("latitude") is not None
    there = distance_km(origin, destination) >= 3
    options = _ways(origin, destination, details, currency, one_way=several) if there else []
    home = None
    if several:
        end = details.get("end_date", "")
        back = {
            "city_name": last.get("city_name", ""),
            "country_code": last.get("country_code", ""),
            "country_name": last.get("country_name", ""),
            "latitude": last["latitude"],
            "longitude": last["longitude"],
        }
        if distance_km(back, origin) >= 3:
            home = {
                "from": back["city_name"],
                "options": _ways(
                    back, origin, {**details, "start_date": end}, currency, one_way=True
                ),
            }
    if not there:
        # Living in the first city: nothing to the start, but a later city still needs a way home.
        return {
            "origin": origin["city_name"],
            "distance_km": 0,
            "same_country": True,
            "options": [],
            "home": home,
            "message": "You're already there: no trip to the start needed.",
        }
    return {
        "origin": origin["city_name"]
        if origin.get("airports")
        else f"{origin['city_name']}, {origin.get('country_name') or origin['country_code']}",
        "distance_km": round(km),
        "same_country": same_country,
        "options": options,
        "home": home,
        "message": "Times are estimates. Flight fares come from Google Flights when shown and "
        "can change until you book; bus and train prices are on the linked sites; taxi prices "
        "are a rough range.",
    }
