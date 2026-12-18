"""Chat answers to "find a cheaper flight", "a faster one", "a cheaper hotel" or "a hotel closer
to the Louvre", from real Google Flights and Google Hotels prices.

When something better is listed it is returned (a hotel comes as a change to apply); when nothing
is, the answer says the one shown is already the cheapest or fastest. Nothing is booked.
"""

import re
from datetime import date

from pydantic import Field

from . import live_prices
from .geography import AmbiguousPlace, resolve_stay
from .models import StrictModel
from .planner import destination_center, distance_km, walk_minutes

FLIGHT = re.compile(r"\b(flights?|fly|flying|tickets?|fares?|airfares?|planes?|airlines?)\b", re.I)
CHEAP = re.compile(r"\b(cheap\w*|less expensive|lower price|budget|save money|afford\w*)\b", re.I)
FAST = re.compile(r"\b(fast\w*|quick\w*|short\w*|less time)\b", re.I)
DIRECT = re.compile(r"\b(direct|non-?stop|no stops?|without (?:a )?stops?|no layovers?)\b", re.I)
UNDER = re.compile(
    r"\b(?:under|below|less than|max(?:imum)?|up to|at most)\s*(?:usd|us\$|\$)?\s*(\d{2,6})"
    r"(?!\s*(?:min|minutes?|km|m\b|hours?|h\b|stars?))",
    re.I,
)
NEAR = re.compile(
    r"\b(?:clos\w*|near\w*|next|walking distance|walk|by)\s+(?:to\s+|from\s+|of\s+)?(?:the\s+)?"
    r"(.{3,80}?)\s*[.?!]*$",
    re.I,
)
TIMES = {
    "morning": (0, 12),
    "afternoon": (12, 17),
    "evening": (17, 24),
    "night": (19, 24),
}


class PriceAsk(StrictModel):
    plan: dict
    message: str = Field(min_length=3, max_length=500)
    day_number: int | None = Field(default=None, ge=1, le=30)


def _money(value):
    return f"USD {float(value):,.0f}"


def _hours(minutes):
    h, m = divmod(int(minutes or 0), 60)
    return f"{h} h {m:02d} min" if h else f"{m} min"


def _short(value):
    d = date.fromisoformat(value)
    return f"{d.day} {d.strftime('%b')}"


def _flight_line(offer):
    stops = (
        "direct"
        if offer["stops"] == 0
        else f"{offer['stops']} stop{'s' if offer['stops'] > 1 else ''}"
        + (f" via {', '.join(offer['via'])}" if offer["via"] else "")
    )
    numbers = f" ({', '.join(offer['flights'])})" if offer["flights"] else ""
    return (
        f"{_money(offer['price'])} on {' + '.join(offer['airlines']) or 'the airline'}{numbers}: "
        f"{offer['from']} {offer['depart']} → {offer['to']} {offer['arrive']}, {stops}, "
        f"{_hours(offer['minutes'])}"
    )


def _answer(message):
    return {"kind": "answer", "message": message}


def _flight_answer(plan, text, client=None):
    from .getting_there import trip_journey

    prefs = (plan.get("planning") or {}).get("preferences") or {}
    origin_text = str(prefs.get("origin") or "").strip()
    if not origin_text:
        return _answer(
            "Tell me where you're travelling from first: type your city in the "
            "“Getting to” box above your itinerary, then ask again."
        )
    origin, destination, pair, start, end = trip_journey(plan, origin_text, client)
    if not pair:
        return _answer(
            f"There's no flight to compare between {origin['city_name']} and "
            f"{destination['city_name']}: they share an airport or none is close enough."
        )
    if live_prices.used_up(asked=True, client=client):
        return _answer(
            "This month's free price checks are used up, so I can't compare fares right now. "
            "“Live fares on Google Flights” in the “Getting to” box still shows them."
        )
    froms, tos = pair
    # Same search as the "Getting to" box, so a question about it costs nothing new.
    found = live_prices.flight_offers(
        [x["code"] for x in froms],
        [x["code"] for x in tos],
        start,
        end,
        (plan.get("details") or {}).get("currency_code", "USD"),
        client,
        asked=True,
    )
    if not found:
        return _answer(
            "Google Flights didn't return fares for these dates just now. "
            "Try again in a moment, or open “Live fares on Google Flights”."
        )
    offers = found["offers"]
    cheapest, quickest = offers[0], live_prices.fastest(offers)
    kind = "round trip" if found["round_trip"] else "one way"
    span = f"{_short(start)}–{_short(end)}" if end else _short(start)
    wants = []
    matching = offers
    if DIRECT.search(text):
        matching = [o for o in matching if o["stops"] == 0]
        wants.append("direct")
    limit = UNDER.search(text)
    if limit:
        matching = [o for o in matching if float(o["price"]) <= float(limit.group(1))]
        wants.append(f"at most USD {int(limit.group(1)):,}")
    for word, (low, high) in TIMES.items():
        if re.search(rf"\b{word}\b", text, re.I):
            matching = [o for o in matching if o["depart"] and low <= int(o["depart"][:2]) < high]
            wants.append(f"leaving in the {word}" if word != "night" else "leaving at night")
            break
    goal = "fastest" if FAST.search(text) and not CHEAP.search(text) else "cheapest"
    tail = (
        f"\n\nPrices are per person, {kind}, {span}, on Google Flights (checked today); "
        "they can change until you book."
    )
    if not matching:
        return _answer(
            f"No flight on Google Flights matches {' and '.join(wants)} for {span}. "
            f"The cheapest is {_flight_line(cheapest)}. "
            f"The fastest is {_flight_line(quickest)}." + tail
        )
    best = (
        live_prices.fastest(matching)
        if goal == "fastest"
        else min(matching, key=lambda o: float(o["price"]))
    )
    extra = f" ({', '.join(wants)})" if wants else ""
    if best is cheapest and goal == "cheapest":
        message = (
            f"{_flight_line(best)} is already the cheapest flight{extra} for {span}; "
            "nothing cheaper is listed."
        )
        if quickest is not cheapest:
            message += f" For less time travelling: {_flight_line(quickest)}."
    elif best is quickest and goal == "fastest":
        message = (
            f"{_flight_line(best)} is already the fastest flight{extra} for {span}; "
            "nothing quicker is listed."
        )
        if quickest is not cheapest:
            message += f" The cheapest is {_flight_line(cheapest)}."
    else:
        message = f"Found the {goal} flight{extra} for {span}: {_flight_line(best)}."
        if goal == "cheapest":
            message += f" Cheapest of all: {_flight_line(cheapest)}."
    return _answer(message + tail)


def _city_of(plan, day_number):
    from .hotels import city_part
    from .multi_city import city_of_day

    where = city_of_day(plan)
    index = 0
    if where and day_number and 1 <= day_number <= len(where):
        index = where[day_number - 1][2]
    part, destination = city_part(plan, index)
    stay = next((s for _d, s, i, _f in where if i == index and s), None) if where else None
    return part, destination, stay


def _hotel_line(hotel, place=None, place_name=""):
    stars = f" {'★' * int(hotel['stars'])}" if isinstance(hotel.get("stars"), int) else ""
    rating = f", rated {hotel['rating']}/5" if hotel.get("rating") else ""
    walk = (
        f", about {walk_minutes(hotel, place)} min walk from {place_name}"
        if place and place_name
        else ""
    )
    return (
        f"{hotel['name']}{stars}: {_money(hotel['total'])} for {hotel['nights']} "
        f"{'night' if hotel['nights'] == 1 else 'nights'} ({_money(hotel['per_night'])} a night)"
        f"{rating}{walk}"
    )


def _hotel_answer(plan, text, day_number, client=None):
    from .hotels import _stay_label, stay_nights

    part, destination, stay = _city_of(plan, day_number)
    city = destination.get("city_name", "")
    check_in, check_out = stay_nights(plan, part)
    if not check_in or not check_out:
        return _answer("This trip has no nights to stay, so there's no hotel to compare.")
    if live_prices.used_up(asked=True, client=client):
        return _answer(
            "This month's free price checks are used up, so I can't compare hotels right now. "
            "The Hotels tab still links each hotel to its prices."
        )
    currency = (plan.get("details") or {}).get("currency_code", "USD")
    stay_name = _stay_label(stay.get("label")) if isinstance(stay, dict) else ""
    current = (
        live_prices.hotel_price(
            stay_name,
            city,
            check_in,
            check_out,
            currency,
            client,
            near=(stay.get("latitude"), stay.get("longitude")),
        )
        if stay_name
        else None
    )
    near_match = NEAR.search(text)
    cheaper = bool(CHEAP.search(text))
    limit = UNDER.search(text)
    max_price = float(limit.group(1)) if limit else None
    if cheaper and current and not max_price:
        max_price = float(current["per_night"]) - 1
    place, place_name = None, ""
    if near_match:
        place_name = near_match.group(1).strip(" ,")
        center = destination_center(destination) or destination
        try:
            spot = resolve_stay(
                place_name,
                {
                    "city_name": city,
                    "country_code": destination.get("country_code", ""),
                    **{k: center[k] for k in ("latitude", "longitude")},
                },
                client,
            )
        except (AmbiguousPlace, ValueError, KeyError):
            return _answer(
                f"I couldn't find “{place_name}” in {city}. Name a sight, street or area there, "
                "for example “a hotel closer to the Louvre”."
            )
        place = {"latitude": spot["latitude"], "longitude": spot["longitude"]}
        query = f"hotels near {place_name}, {city}"
    elif isinstance(stay, dict):
        place = {"latitude": stay["latitude"], "longitude": stay["longitude"]}
        place_name = stay_name
        query = f"hotels near {stay_name}, {city}"
    else:
        center = destination_center(destination) or destination
        place = {"latitude": center["latitude"], "longitude": center["longitude"]}
        query = f"hotels in {city}"
    found = live_prices.hotel_list(
        query,
        check_in,
        check_out,
        currency,
        client,
        cheapest=cheaper or bool(limit),
        max_price=max_price,
    )
    if found is None:
        return _answer(
            "Google Hotels didn't return prices just now. Try again in a moment, "
            "or open the Hotels tab."
        )
    # Close by: within about 15 minutes' walk of the place (25 for "cheaper").
    reach = 1.2 if near_match else 2.0
    hotels = [
        h
        for h in found["hotels"]
        if distance_km(h, place) <= reach
        and (max_price is None or float(h["per_night"]) <= max_price)
        and _stay_label(h["name"]).lower() != stay_name.lower()
        # A real hotel guests rate well: no apartments, nothing under 3.5 out of 5.
        and not re.search(r"\b(apartments?|appartements?|flat|studio|residence)\b", h["name"], re.I)
        and (not isinstance(h.get("rating"), (int, float)) or h["rating"] >= 3.5)
    ]
    if near_match and current and isinstance(stay, dict):
        # Closer than the current hotel, or there is nothing to gain.
        now = distance_km(stay, place)
        hotels = [h for h in hotels if distance_km(h, place) < now - 0.15]
    hotels.sort(
        key=lambda h: (
            (float(h["per_night"]), distance_km(h, place))
            if cheaper or limit
            else (distance_km(h, place), float(h["per_night"]))
        )
    )
    nights = f"{_short(check_in)}–{_short(check_out)}"
    tail = (
        f"\n\nPrices are the lowest on Google Hotels for {nights}, taxes included (checked today); "
        "they can change until you book."
    )
    if not hotels:
        if near_match and isinstance(stay, dict) and current:
            where = f"closer to {place_name} than {stay_name}"
        elif near_match:
            where = f"within walking distance of {place_name}"
        else:
            where = f"near {place_name or city}"
        what = "cheaper hotel" if cheaper or limit else "hotel"
        message = f"No {what} {where} is listed on Google Hotels for {nights}"
        if current:
            message += (
                f", so {stay_name} at {_money(current['per_night'])} a night is already the "
                f"{'cheapest' if cheaper else 'best'} choice"
            )
        return _answer(message + "." + tail)
    best = hotels[0]
    others = "".join(f"\n• {_hotel_line(h, place, place_name)}" for h in hotels[1:3])
    saving = (
        f" That's {_money((float(current['per_night']) - float(best['per_night'])))} a night "
        f"less than {stay_name}."
        if current and float(best["per_night"]) < float(current["per_night"])
        else f" That's {_money(float(best['per_night']) - float(current['per_night']))} a night "
        f"more than {stay_name}."
        if current and float(best["per_night"]) > float(current["per_night"])
        else ""
    )
    message = f"Found: {_hotel_line(best, place, place_name)}.{saving}"
    if others:
        message += f"\nAlso listed:{others}"
    message += "\nApply below to make it your hotel; each day's walks start there." + tail
    return {
        "kind": "answer",
        "message": message,
        "stay": {
            "label": f"{best['name']}, {city}"[:150],
            "latitude": best["latitude"],
            "longitude": best["longitude"],
        },
    }


def answer(body: PriceAsk, client=None):
    text = " ".join(body.message.split())
    if FLIGHT.search(text):
        return _flight_answer(body.plan, text, client)
    return _hotel_answer(body.plan, text, body.day_number, client)
