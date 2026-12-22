"""Trips through several cities: each city is planned on its own dates, then the days are joined.

The first city is the trip's destination; `preferences.cities` lists the cities after it, each
with its number of days and, once chosen, its hotel. Every city goes through the same
source -> filter -> group -> route check -> assembly -> validation steps as a one-city trip.
The move between cities is framed by `day_frame` on the first day in each new city, so it is
rebuilt after every change like breakfast and dinner are.
"""

import re
from datetime import timedelta
from decimal import ROUND_DOWN, Decimal

from .models import CURRENCIES


def for_city(text, city):
    """Written interests for one city of a route: "In Florence: the Uffizi." only reaches Florence.

    Sentences that name no city ("I love museums.") reach every city."""
    if not text or not re.search(r"\bIn [^:.;]{2,40}:", text):
        return text
    kept = []
    for part in re.split(r"(?<=[.;])\s+", text):
        named = re.match(r"\s*In ([^:.;]{2,40}):", part)
        if not named or named.group(1).strip().casefold() == city.casefold():
            kept.append(part)
    return " ".join(kept).strip()


def segments(request):
    """One request per city, with that city's dates, budget share and hotel."""
    cities = request.preferences.cities
    if not cities:
        return [request]
    details = request.details
    first = details.day_count - sum(c.days for c in cities)
    spans = [(details.destination, first, request.preferences.stay)] + [
        (c.destination, c.days, c.stay) for c in cities
    ]
    unit = Decimal(1) if CURRENCIES[details.currency_code] == 0 else Decimal("0.01")
    total = Decimal(details.budget_amount)
    parts, start = [], details.start_date
    for destination, days, stay in spans:
        share = (total * days / details.day_count).quantize(unit, rounding=ROUND_DOWN)
        part_details = details.model_copy(
            update={
                "destination": destination,
                "start_date": start,
                "end_date": start + timedelta(days=days - 1),
                "day_count": days,
                "budget_amount": f"{share:.2f}",
            }
        )
        # Arrival and return times belong to the whole trip; they are fitted after joining.
        part_prefs = request.preferences.model_copy(
            update={
                "cities": [],
                "stay": stay,
                "journey": None,
                "interests_text": for_city(
                    request.preferences.interests_text, destination.city_name
                ),
            }
        )
        parts.append(
            request.model_copy(update={"details": part_details, "preferences": part_prefs})
        )
        start += timedelta(days=days)
    return parts


def join(request, plans, client=None):
    """One trip from the plans of each city, in order, with the moves between them framed."""
    if len(plans) == 1:
        return plans[0]
    from .day_frame import reframe

    trip = plans[0]
    seen = set()
    days = []
    for plan in plans:
        for day in plan["days"]:
            for a in day["activities"]:
                # Ids stay unique across cities (each city numbers its own days from 0).
                while a["activity_id"] in seen:
                    a["activity_id"] = f"{a['activity_id']}-x"[:150]
                seen.add(a["activity_id"])
            days.append(day)
    trip["days"] = days
    trip["details"] = request.details.model_dump(mode="json", exclude_none=True)
    names = [p["details"]["destination"]["city_name"] for p in plans]
    trip["title"] = (
        f"{', '.join(names[:-1])} and {names[-1]}"[:120] if len(names) > 1 else trip["title"]
    )
    planning = trip["planning"]
    planning["routes"] = (
        "checked" if all(p["planning"].get("routes") == "checked" for p in plans) else "estimated"
    )
    prefs = planning["preferences"]
    journey = request.preferences.journey
    if journey:
        prefs["journey"] = journey.model_dump()
    else:
        prefs.pop("journey", None)
    prefs["cities"] = [
        {
            "destination": city.destination.model_dump(mode="json", exclude_none=True),
            "days": city.days,
            **(
                {"stay": plan["planning"]["preferences"]["stay"]}
                if plan["planning"]["preferences"].get("stay")
                else {}
            ),
        }
        for city, plan in zip(request.preferences.cities, plans[1:], strict=True)
    ]
    return reframe(trip, client)


def city_of_day(plan):
    """For each day: (destination, stay, index of the city, is it the first day there)."""
    details = plan.get("details") or {}
    prefs = (plan.get("planning") or {}).get("preferences") or {}
    cities = [c for c in prefs.get("cities") or [] if isinstance(c, dict)]
    days = plan.get("days") or []
    first = max(1, len(days) - sum(int(c.get("days") or 0) for c in cities))
    spans = [(details.get("destination") or {}, prefs.get("stay"), first)] + [
        (c.get("destination") or {}, c.get("stay"), int(c.get("days") or 0)) for c in cities
    ]
    out = []
    for index, (dest, stay, count) in enumerate(spans):
        for n in range(count):
            out.append((dest, stay, index, n == 0))
    while len(out) < len(days):
        out.append(out[-1] if out else (details.get("destination") or {}, None, 0, False))
    return out[: len(days)]


def leg_between(a, b):
    """How the traveller gets from one city to the next: (by, minutes, note). Estimates only."""
    from .getting_there import NO_ROAD, road_km
    from .planner import distance_km

    if a.get("latitude") is None or b.get("latitude") is None:
        return "ground", 180, "Time to confirm: compare buses and trains"
    km = road_km(a, b)
    straight = distance_km(a, b)
    road = frozenset((a.get("country_code"), b.get("country_code"))) not in NO_ROAD
    if road and km <= 650:
        # Door to door by train or coach: the ride plus getting to and from the stations.
        # Longer runs are usually on faster intercity lines.
        speed = 70 if km < 100 else 110 if km < 250 else 140
        minutes = int(-(-(km / speed * 60 + 45) // 15) * 15)
        return "ground", minutes, f"about {round(km)} km by train or coach"
    # Flying: to the airport, check-in, the flight, bags and the ride into town.
    flight = straight / 780 * 60 + 35
    minutes = int(-(-(45 + 90 + flight + 30 + 45) // 15) * 15)
    return "flight", minutes, f"about {round(straight)} km, usually a flight"
