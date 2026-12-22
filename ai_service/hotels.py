"""Hotel picks for a trip: real OpenStreetMap hotels near the stops, matched to the budget.

Prices are never invented: the budget only chooses a hotel class (by star rating), and the
traveller checks live prices on the booking sites the page links to.
"""

import os
import re
import time
from datetime import date, timedelta
from decimal import Decimal

import httpx
from pydantic import Field

from . import geography
from .geography import USER_AGENT
from .models import StrictModel
from .planner import destination_center, distance_km, stay_leg, walk_minutes
from .providers import ProviderError

# Rough euro value of one unit, only to place a daily budget in a hotel class.
TO_EUR = {
    "EUR": 1,
    "USD": 0.92,
    "GBP": 1.17,
    "CHF": 1.05,
    "CAD": 0.68,
    "AUD": 0.61,
    "NZD": 0.56,
    "JPY": 0.0062,
    "CNY": 0.13,
    "INR": 0.011,
    "AED": 0.25,
    "SAR": 0.25,
    "QAR": 0.25,
    "TRY": 0.027,
    "MAD": 0.092,
    "EGP": 0.019,
    "SEK": 0.088,
    "NOK": 0.086,
    "DKK": 0.134,
    "PLN": 0.23,
    "CZK": 0.04,
    "HUF": 0.0025,
    "MXN": 0.05,
    "BRL": 0.17,
    "ZAR": 0.05,
    "THB": 0.026,
    "SGD": 0.69,
    "KRW": 0.00068,
}
TIERS = {
    "budget": {
        "label": "Budget",
        "stars": (1, 3),
        "about": "hostels, guest houses and 1–3★ hotels",
    },
    "mid": {"label": "Mid-range", "stars": (3, 4), "about": "3–4★ hotels"},
    "comfort": {"label": "Comfort", "stars": (4, 5), "about": "4–5★ hotels"},
}
KINDS = {"hotel": "Hotel", "hostel": "Hostel", "guest_house": "Guest house", "motel": "Motel"}
_PICKS = {}


class HotelRequest(StrictModel):
    plan: dict
    # Which city of a trip through several (0 is the first).
    city: int = Field(default=0, ge=0, le=3)
    # Price the suggestions too (the Hotels tab); otherwise only the chosen hotel is priced.
    prices: bool = False


def budget_tier(details):
    """('budget'|'mid'|'comfort', euros a day or None) from the trip's own budget."""
    try:
        amount = Decimal(str(details.get("budget_amount", "0")))
        days = max(1, int(details.get("day_count") or 1))
    except (ArithmeticError, ValueError, TypeError):
        return "mid", None
    rate = TO_EUR.get(details.get("currency_code", ""))
    if rate is None or amount <= 0:
        return "mid", None
    daily = float(amount) * rate / days
    if daily < 50:
        return "budget", daily
    if daily <= 150:
        return "mid", daily
    return "comfort", daily


def stops(plan):
    return [
        a["place"]
        for day in plan.get("days", [])
        for a in day.get("activities", [])
        if isinstance(a.get("place"), dict)
        and isinstance(a["place"].get("latitude"), (int, float))
        and isinstance(a["place"].get("longitude"), (int, float))
    ]


def search_hotels(lat, lon, client, d=0.012):
    """Named hotels in a box about d degrees each way (0.012 is about 1.3 km)."""
    key = (round(lat, 3), round(lon, 3), d)
    if key in _PICKS:
        return _PICKS[key]
    with geography._nominatim_lock:
        pause = max(0, 1.05 - (time.monotonic() - geography._last_nominatim))
        if pause:
            time.sleep(pause)
        geography._last_nominatim = time.monotonic()
        try:
            response = client.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": "hotel",
                    "format": "jsonv2",
                    "viewbox": f"{lon - d},{lat + d},{lon + d},{lat - d}",
                    "bounded": 1,
                    "extratags": 1,
                    "namedetails": 1,
                    "limit": 40,
                },
                timeout=10,
                follow_redirects=False,
            )
            if response.status_code != 200 or len(response.content) > 2_000_000:
                raise ProviderError("Hotel suggestions are unavailable right now.")
            raw = response.json()
        except (httpx.HTTPError, ValueError) as e:
            raise ProviderError("Hotel suggestions are unavailable right now.") from e
    if not isinstance(raw, list):
        raise ProviderError("Hotel suggestions are unavailable right now.")
    found = []
    for item in raw[:40]:
        if not isinstance(item, dict) or item.get("type") not in KINDS:
            continue
        names = item.get("namedetails") if isinstance(item.get("namedetails"), dict) else {}
        # Prefer the English name a traveller can search for; keep the local one otherwise.
        name = names.get("name:en") or item.get("name")
        if isinstance(name, str):
            # "Seven Hills Hotel вид с крыши": keep the Latin name, drop a note in another script.
            mixed = re.match(r"^([A-Za-z0-9À-ɏ&'’.,\- ]{4,}?)\s+[^\x00-\u024f]", name)
            if mixed:
                name = mixed.group(1).strip(" -,")
        tags = item.get("extratags") if isinstance(item.get("extratags"), dict) else {}
        try:
            hlat, hlon = float(item["lat"]), float(item["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if (
            not isinstance(name, str)
            or not 4 <= len(name) <= 120
            or name.strip().lower() in {"hotel", "hostel", "guest house"}
            or re.search(r"airbnb|apartment \d|^room ", name, re.I)
        ):
            continue
        stars = tags.get("stars", "")
        stars = int(stars[0]) if isinstance(stars, str) and stars[:1] in "12345" and stars else None
        website = tags.get("website") or tags.get("contact:website") or ""
        found.append(
            {
                "name": name.strip(),
                "kind": KINDS[item["type"]],
                "stars": stars,
                "latitude": hlat,
                "longitude": hlon,
                "website": website
                if isinstance(website, str) and re.match(r"^https?://[^\s<>\"]{3,200}$", website)
                else "",
                "source": f"https://www.openstreetmap.org/{item.get('osm_type', 'node')}/{int(item.get('osm_id', 0))}",
            }
        )
    _PICKS[key] = found
    if len(_PICKS) > 300:
        _PICKS.pop(next(iter(_PICKS)))
    return found


def fit(hotel, tier):
    low, high = TIERS[tier]["stars"]
    if hotel["stars"] is not None:
        return (
            0
            if low <= hotel["stars"] <= high
            else 2 + min(abs(hotel["stars"] - low), abs(hotel["stars"] - high))
        )
    if tier == "budget" and hotel["kind"] in ("Hostel", "Guest house"):
        return 0
    return 1 if tier != "comfort" else 3


def city_part(plan, city):
    """The days of one city of the trip and that city's destination, for picking its hotel."""
    from .multi_city import city_of_day

    where = city_of_day(plan)
    if city and not any(index == city for _d, _s, index, _f in where):
        raise ValueError("This trip has no such city.")
    days = [day for day, (_d, _s, index, _f) in zip(plan.get("days", []), where) if index == city]
    destination = next(
        (dest for dest, _s, index, _f in where if index == city),
        plan.get("details", {}).get("destination", {}),
    )
    return {**plan, "days": days}, destination


def city_of_stays(plan):
    from .multi_city import city_of_day

    return city_of_day(plan)


def stay_nights(plan, part):
    """(check-in, check-out) for one city's days: the move day sleeps in the next city."""
    days = [d.get("day_date") for d in part.get("days", []) if d.get("day_date")]
    every = [d.get("day_date") for d in plan.get("days", []) if d.get("day_date")]
    if not days or not every:
        return None, None
    if days[-1] == every[-1]:
        return days[0], plan.get("details", {}).get("end_date") or days[-1]
    try:
        after = date.fromisoformat(days[-1]) + timedelta(days=1)
    except ValueError:
        return None, None
    return days[0], after.isoformat()


def _stay_label(label):
    """ "Hotel Regency ★★★★★, Florence" -> "Hotel Regency"."""
    return re.split(r"[★☆,·]", str(label or ""))[0].strip()


def hotel_picks(body: HotelRequest, client=None):
    plan, destination = city_part(body.plan, body.city)
    details = {**body.plan.get("details", {}), "destination": destination}
    points = stops(plan)
    # The median point ignores a lone far-off day trip, so the hotel sits where most days are.
    centre = (
        {
            "latitude": sorted(p["latitude"] for p in points)[len(points) // 2],
            "longitude": sorted(p["longitude"] for p in points)[len(points) // 2],
        }
        if points
        else destination_center(details.get("destination", {}))
    )
    if centre is None:
        raise ProviderError("Add a few places to the trip first.")
    tier, daily = budget_tier(details)
    owned = client is None
    if owned:
        client = httpx.Client(headers={"User-Agent": USER_AGENT})
    try:
        hotels = search_hotels(centre["latitude"], centre["longitude"], client)
        if not any(fit(h, tier) == 0 for h in hotels):
            # Nothing of the right class nearby: look a little further (about 3 km).
            wider = search_hotels(centre["latitude"], centre["longitude"], client, d=0.028)
            seen = {h["source"] for h in hotels}
            hotels = hotels + [h for h in wider if h["source"] not in seen]
    finally:
        if owned:
            client.close()
    ranked = sorted(
        hotels,
        key=lambda h: (
            fit(h, tier),
            -(h["stars"] or 0) if tier == "comfort" else 0,
            distance_km(h, centre),
        ),
    )[:3]
    # Real prices for the trip's nights from Google Hotels, when a free SerpApi key is set.
    from .live_prices import hotel_price

    check_in, check_out = stay_nights(body.plan, plan)
    city_name = destination.get("city_name", "")
    currency = details.get("currency_code", "USD")
    stay = next(
        (s for _d, s, index, _f in city_of_stays(body.plan) if index == body.city and s), None
    )
    asks = (
        [(hotel["name"], (hotel["latitude"], hotel["longitude"])) for hotel in ranked]
        if body.prices
        else []
    )
    stay_ask = (
        (_stay_label(stay.get("label")), (stay.get("latitude"), stay.get("longitude")))
        if isinstance(stay, dict)
        else None
    )
    # The chosen hotel is often one of the picks: one search serves both.
    if stay_ask and all(stay_ask[0] != name for name, _near in asks):
        asks.append(stay_ask)
    # The searches run side by side so the answer stays quick.
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=4) as pool:
        found = dict(
            zip(
                [name for name, _near in asks],
                pool.map(
                    lambda ask: hotel_price(
                        ask[0], city_name, check_in, check_out, currency, near=ask[1]
                    ),
                    asks,
                ),
            )
        )
    picks = [
        {
            **hotel,
            "walk_minutes": walk_minutes(hotel, centre) if points else None,
            "matches": fit(hotel, tier) == 0,
            "price": found.get(hotel["name"]) if body.prices else None,
        }
        for hotel in ranked
    ]
    stay_price = found.get(stay_ask[0]) if stay_ask else None
    return {
        "tier": tier,
        "tier_label": TIERS[tier]["label"],
        "about": TIERS[tier]["about"],
        "daily_eur": round(daily) if daily is not None else None,
        "daily_usd": round(daily / TO_EUR["USD"]) if daily is not None else None,
        "picks": picks,
        "stay_price": stay_price,
        "source": "OpenStreetMap",
    }


def add_hotel(plan, client=None):
    """Choose the hotel for the trip: the top budget pick near the middle of the plan.

    Each day then starts from it: the first stop keeps its time and the walk (or ride) from
    the hotel is estimated. A traveller who already named a hotel keeps theirs. A failed
    search leaves the plan without a hotel; the Hotels tab can still search later.
    """
    if os.environ.get("HOTEL_AUTO_PICK", "1") == "0":
        return plan  # the browser test servers never call the real map service
    preferences = plan.get("planning", {}).get("preferences")
    if not isinstance(preferences, dict) or preferences.get("stay"):
        return plan
    try:
        found = hotel_picks(HotelRequest(plan=plan), client)
    except (ProviderError, ValueError):
        return plan
    if not found["picks"]:
        return plan
    top = found["picks"][0]
    stars = f" {'★' * top['stars']}" if top.get("stars") else ""
    stay = {
        "label": f"{top['name']}{stars}"[:150],
        "latitude": top["latitude"],
        "longitude": top["longitude"],
        "source_url": top["source"][:300],
    }
    preferences["stay"] = stay
    for day in plan.get("days", []):
        first = next(iter(day.get("activities", [])), None)
        place = first.get("place") if first else None
        if not place or place.get("latitude") is None:
            continue
        first["travel_minutes_before"] = stay_leg(stay, place)
    return plan


class HotelBrowse(StrictModel):
    plan: dict
    city: int = Field(default=0, ge=0, le=3)
    stars: int | None = Field(default=None, ge=2, le=5)
    sort: str = Field(default="best", pattern=r"^(best|price|rating)$")
    max_price: int | None = Field(default=None, ge=20, le=5000)


def browse_hotels(body: HotelBrowse, client=None):
    """Every hotel Google Hotels lists in this city for the trip's nights, filtered by class and
    price and sorted as the traveller asks, each with its real price, rating and photo."""
    from .live_prices import hotel_list

    plan, destination = city_part(body.plan, body.city)
    details = body.plan.get("details", {})
    check_in, check_out = stay_nights(body.plan, plan)
    city = destination.get("city_name", "")
    country = destination.get("country_name") or destination.get("country_code") or ""
    if not city:
        raise ValueError("This trip has no city to search.")
    if not check_in or not check_out or check_out <= check_in:
        raise ValueError("A day trip has no night to book.")
    found = hotel_list(
        f"hotels in {city}, {country}".strip(", "),
        check_in,
        check_out,
        details.get("currency_code", "USD"),
        client,
        cheapest=body.sort == "price",
        max_price=body.max_price,
        stars=body.stars,
        top_rated=body.sort == "rating",
        asked=False,
    )
    if found is None:
        raise ProviderError(
            "Hotel prices could not be checked just now. The booking sites below have them."
        )
    points = stops(plan)
    centre = (
        {
            "latitude": sorted(p["latitude"] for p in points)[len(points) // 2],
            "longitude": sorted(p["longitude"] for p in points)[len(points) // 2],
        }
        if points
        else None
    )
    hotels = [
        {**h, "walk_minutes": walk_minutes(h, centre) if centre else None}
        for h in found["hotels"]
        if not body.stars or (h.get("stars") == body.stars and not h.get("hostel"))
    ]
    # Google's own order is only roughly by price or rating; the traveller asked for exact.
    if body.sort == "price":
        hotels.sort(key=lambda h: float(h["per_night"]))
    elif body.sort == "rating":
        hotels.sort(key=lambda h: (-(h.get("rating") or 0), -(h.get("reviews") or 0)))
    hotels = hotels[:12]
    return {
        "hotels": hotels,
        "link": found["link"],
        "checked": found["checked"],
        "nights": (date.fromisoformat(check_out) - date.fromisoformat(check_in)).days,
        "source": "Google Hotels",
    }
