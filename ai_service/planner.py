"""Source-backed catalog preview, deliberately separate from future live AI generation."""

import json
import math
import re
import unicodedata
from datetime import timedelta
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

from .models import PlanningRequest

ROOT = Path(__file__).resolve().parents[1]


class PlanningError(ValueError):
    pass


def normalized(value):
    text = "".join(
        c for c in unicodedata.normalize("NFD", value.lower()) if not unicodedata.combining(c)
    )
    return re.sub(r"\b(museum|market|park|mall|landmark)s\b", r"\1", text)


def excluded(place, preferences):
    if set(place["avoidTags"]) & set(preferences.avoid):
        return True
    searchable = normalized(" ".join([place["name"], place["tag"], *place["avoidTags"]]))
    return any(
        normalized(term.strip()) in searchable
        for term in [*re.split(r"[,;\n]", preferences.exclude), *preferences.resolved_exclusions]
        if term.strip()
    )


def distance_km(a, b):
    lat1, lat2 = math.radians(a["latitude"]), math.radians(b["latitude"])
    dlat, dlon = lat2 - lat1, math.radians(b["longitude"] - a["longitude"])
    hav = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(min(1, max(0, hav))))


def destination_center(destination):
    """Coordinates of a destination, or the centre of a catalog city's curated places."""
    if destination.get("latitude") is not None and destination.get("longitude") is not None:
        return {"latitude": destination["latitude"], "longitude": destination["longitude"]}
    with (ROOT / "database/curated-places.json").open(encoding="utf-8") as stream:
        city = next(
            (
                c
                for c in json.load(stream)
                if c["destinationId"] == destination.get("destination_id")
            ),
            None,
        )
    if city is None:
        return None
    points = [p for area in city["neighborhoods"] for p in area["places"]]
    return {
        "latitude": sum(p["latitude"] for p in points) / len(points),
        "longitude": sum(p["longitude"] for p in points) / len(points),
    }


def walk_minutes(a, b):
    """Street-distance estimate: 1.35 x straight line at 4.2 km/h, at least 5 minutes."""
    return max(5, math.ceil(distance_km(a, b) * 1.35 / 4.2 * 60))


LONG_WALK = 35


def stay_leg(a, b):
    """Minutes from the hotel to a stop: walking, or for a long way bus, train or taxi.

    Transit is a rough door-to-door estimate (12 min of walking and waiting plus 18 km/h),
    not a timetable.
    """
    walk = walk_minutes(a, b)
    if walk <= LONG_WALK:
        return walk
    return max(LONG_WALK, -(-(12 + distance_km(a, b) * 1.3 / 18 * 60) // 5) * 5)


def stay_note(minutes):
    return f"About {minutes} min walk from where you are staying (estimate)."


def clock(at):
    at = int(round(at))
    return f"{at // 60:02d}:{at % 60:02d}"


def cluster_candidates(areas, request):
    """Rank named source neighborhoods and enforce a compact coordinate-based route."""
    prefs = request.preferences
    ranked = []
    for area in areas:
        choices = [
            p
            for p in area["places"]
            if not excluded(p, prefs) and (Decimal(request.details.budget_amount) != 0 or p["free"])
        ]
        if choices:
            ranked.append((sum(p["tag"] in prefs.focus for p in choices), area["name"], choices))
    # Stable sorting preserves catalog order for equal interest coverage.
    ranked.sort(key=lambda item: -item[0])
    groups = []
    for _, name, choices in ranked:
        choices.sort(key=lambda place: place["tag"] not in prefs.focus)
        ordered = []
        while choices and len(ordered) < prefs.pace:
            if ordered:
                choices.sort(key=lambda p: distance_km(ordered[-1], p))
            candidate = choices.pop(0)
            # Pairwise bounds also prevent a chain of short legs sprawling across the city.
            radius = 1.0 if prefs.walking == "short" else 2.5
            if any(distance_km(candidate, prior) > radius for prior in ordered):
                continue
            ordered.append(candidate)
        groups.append((name, ordered))
    return groups


def build_catalog_preview(request: PlanningRequest, city=None, method="curated"):
    if city is None:
        with (ROOT / "database/curated-places.json").open(encoding="utf-8") as stream:
            catalog = json.load(stream)
        city = next(
            (
                c
                for c in catalog
                if c["destinationId"] == request.details.destination.destination_id
            ),
            None,
        )
    if city is None:
        raise PlanningError("Choose a supported catalog destination.")
    groups = cluster_candidates(city["neighborhoods"], request)
    if not groups:
        raise PlanningError(
            "These exclusions leave no matching places. Adjust them or start with empty days."
        )
    prefs = request.preferences
    start = sum(int(part) * factor for part, factor in zip(prefs.start.split(":"), [60, 1]))
    days = []
    for index in range(request.details.day_count):
        day = {
            "day_date": (request.details.start_date + timedelta(days=index)).isoformat(),
            "day_title": "A day to make your own",
            "activities": [],
        }
        if index < len(groups):
            name, selected = groups[index]
            day["day_title"] = name
            stay = prefs.stay.model_dump() if prefs.stay else None
            # Walk the day's chain from whichever end is closer to where the traveller sleeps.
            if stay and len(selected) > 1:
                if distance_km(stay, selected[-1]) < distance_km(stay, selected[0]):
                    selected = list(reversed(selected))
            # Reserve a full break and buffers before adding each main activity.
            activities, at, previous, break_added = [], start, None, False
            for place in selected:
                travel = (
                    walk_minutes(previous, place)
                    if previous
                    else (stay_leg(stay, place) if stay else 0)
                )
                # With a stay, the day's start time is when the traveller leaves it.
                begins = at + (travel + 15 if previous else travel)
                if stay and not previous:
                    begins = -(-begins // 5) * 5  # a 09:53 arrival reads better as 09:55
                ends = begins + place["duration"]
                if ends + (75 if not break_added else 0) > 18 * 60 + 30:
                    continue
                activities.append(
                    {
                        "activity_id": f"place-{place['id']}-{index}",
                        "place_id": None,
                        "sequence_no": len(activities) + 1,
                        "title": place["name"],
                        "start_time": clock(begins),
                        "end_time": clock(ends),
                        "travel_minutes_before": travel if previous or stay else None,
                        "origin": "user",
                        "place": {
                            "name": place["name"],
                            "latitude": place["latitude"],
                            "longitude": place["longitude"],
                        },
                        "notes": f"{name}. Source: {place['source']}\nIdentity and coordinates checked {place['checked']}. Catalog preview, not live AI. Visit duration is suggested; check current opening hours and admission. Walking time is an unverified estimate.",
                        "costs": [
                            {
                                "category": "activity",
                                "estimated_amount": "0.00" if place["free"] else None,
                                "estimate_source": "Public-area visit; extras excluded"
                                if place["free"]
                                else "Check current admission",
                            },
                            {
                                "category": "local_travel",
                                "estimated_amount": "0.00",
                                "estimate_source": "Walking; transport not included",
                            },
                        ],
                    }
                )
                at, previous = ends, place
                if not break_added and (
                    len(activities) == (1 if prefs.pace == 2 else 2) or place is selected[-1]
                ):
                    # A morning that ends early becomes coffee and wandering until lunch is over,
                    # so lunch is never scheduled mid-morning.
                    rest_ends = max(at + 75, 13 * 60) if place is not selected[-1] else at + 75
                    activities.append(
                        {
                            "activity_id": f"break-{index}-{uuid4().hex[:12]}",
                            "place_id": None,
                            "sequence_no": len(activities) + 1,
                            "title": "Lunch, coffee & free time",
                            "start_time": clock(at + 15),
                            "end_time": clock(rest_ends),
                            "travel_minutes_before": 0,
                            "origin": "user",
                            "place": None,
                            "notes": f"Unbooked downtime in {name}. Choose a nearby place to eat or rest. No availability or reservation is assumed.",
                            "costs": [
                                {
                                    "category": "food",
                                    "estimated_amount": None,
                                    "estimate_source": "Choose a nearby cafe or restaurant",
                                }
                            ],
                        }
                    )
                    at = rest_ends
                    break_added = True
            if activities and not break_added:
                activities.append(
                    {
                        "activity_id": f"break-{index}-{uuid4().hex[:12]}",
                        "place_id": None,
                        "sequence_no": len(activities) + 1,
                        "title": "Lunch, coffee & free time",
                        "start_time": clock(at + 15),
                        "end_time": clock(at + 75),
                        "travel_minutes_before": 0,
                        "origin": "user",
                        "place": None,
                        "notes": f"Unbooked downtime in {name}.",
                        "costs": [
                            {
                                "category": "food",
                                "estimated_amount": None,
                                "estimate_source": "Choose a nearby cafe or restaurant",
                            }
                        ],
                    }
                )
            day["activities"] = activities
        days.append(day)
    if not any(day["activities"] for day in days):
        raise PlanningError("No matching stops fit the requested schedule.")
    return {
        "id": f"trip-{uuid4()}",
        "source": "manual",
        "title": f"{request.details.destination.city_name} at your pace",
        "details": request.details.model_dump(mode="json", exclude_none=True),
        "planning": {
            "method": method,
            "routes": "estimated",
            "preferences": prefs.model_dump(),
        },
        "days": days,
    }
