"""Source-backed catalog edits. Distance estimates are never verified routes."""

import copy
import json
import math
from pathlib import Path
from uuid import uuid4

from .locks import locks_of
from .models import Preferences
from .planner import distance_km, excluded, normalized


def _day_destination(body):
    """The city the edited day is spent in (a trip may move between cities)."""
    from .multi_city import city_of_day

    where = city_of_day(body.plan)
    index = getattr(body, "day_number", 1) - 1
    if 0 <= index < len(where) and where[index][0]:
        return where[index][0]
    return body.plan["details"]["destination"]


def candidates(body):
    if body._discovery_places is not None:
        # Includes places just searched for this request (any planning method).
        return body._discovery_places
    if body.plan.get("planning", {}).get("method") in ["discovery", "ai"]:
        if body._discovery_places is None:
            from .discovery import discover_places
            from .models import Destination

            prefs = body.plan["planning"]["preferences"]
            body._discovery_places = discover_places(
                Destination.model_validate(_day_destination(body)),
                "",
                prefs.get("exclude", ""),
            )
        return body._discovery_places

    catalog = json.loads(
        (Path(__file__).resolve().parents[1] / "database/curated-places.json").read_text(
            encoding="utf-8"
        )
    )
    city = next(
        (c for c in catalog if c["destinationId"] == _day_destination(body).get("destination_id")),
        None,
    )
    return [p for area in city["neighborhoods"] for p in area["places"]] if city else []


def preferences(body):
    return Preferences.model_validate(
        body.plan.get("planning", {}).get(
            "preferences",
            {
                "focus": [i["name"] for i in body.plan["details"]["interests"]],
                "pace": 3,
                "start": "09:30",
                "walking": "walk",
                "avoid": [],
                "exclude": "",
            },
        )
    )


def match_name(items, value, key="title"):
    value = normalized(value.strip().rstrip(".!"))
    exact = [i for i in items if normalized(i[key]) == value]
    matches = exact or [i for i in items if len(value) >= 4 and value in normalized(i[key])]
    return matches[0] if len(matches) == 1 else None


def rest(activity):
    return activity["activity_id"].startswith("break-") or (
        activity["place"] is None and any(c["category"] == "food" for c in activity["costs"])
    )


def route_distance(activities):
    places = [a["place"] for a in activities if not rest(a)]
    if any(p is None or p["latitude"] is None or p["longitude"] is None for p in places):
        raise ValueError(
            "This day has missing locations. Walking distance cannot be compared reliably."
        )
    return sum(distance_km(a, b) for a, b in zip(places, places[1:]))


def schedule(activities, prefs):
    from .edits import clock, minute

    at = minute(prefs.start)
    previous = None
    for n, a in enumerate(activities):
        duration = minute(a["end_time"]) - minute(a["start_time"])
        travel = None
        if rest(a):
            travel = 0
        elif (
            a["place"]
            and a["place"]["latitude"] is not None
            and a["place"]["longitude"] is not None
        ):
            if previous:
                travel = max(5, math.ceil(distance_km(previous, a["place"]) * 1.35 / 4.2 * 60))
            previous = a["place"]
        else:
            raise ValueError(
                "A stop has no usable location. A safe replacement schedule cannot be estimated."
            )
        at += (15 + (travel or 0)) if n else 0
        a.update(
            sequence_no=n + 1,
            start_time=clock(at),
            end_time=clock(at + duration),
            travel_minutes_before=travel,
        )
        at += duration
    if at > 18 * 60 + 30:
        raise ValueError("This would finish after 18:30. Remove a stop or choose a shorter visit.")


def apply_catalog_edit(body, intent):
    from .edits import EditRequest, clock

    plan = copy.deepcopy(body.plan)
    day = plan["days"][body.day_number - 1]
    activities = day["activities"]
    prefs = preferences(body)
    original_start = activities[0]["start_time"] if activities else prefs.start
    before = copy.deepcopy(activities)
    if intent.action == "less_walking":
        locked = locks_of(body.plan)
        mains = [a for a in activities if not rest(a) and a["activity_id"] not in locked]
        old = route_distance(activities)
        options = (
            [(route_distance([a for a in activities if a is not stop]), stop) for stop in mains]
            if len(mains) > 1
            else []
        )
        if not options or min(v for v, _ in options) >= old - 0.001:
            return {
                "kind": "clarification",
                "message": "This day already has minimal estimated walking between its stops. I cannot promise less walking without a checked transport route.",
            }
        _, removed = min(options, key=lambda v: v[0])
        activities.remove(removed)
    else:
        place = next((p for p in candidates(body) if p["id"] == intent.value), None)
        if not place:
            raise ValueError("Choose a source-backed place available for this destination.")
        if excluded(place, prefs):
            raise ValueError("That place conflicts with your things-to-skip preferences.")
        if plan["details"]["budget_amount"] == "0.00" and not place["free"]:
            raise ValueError(
                "This place has unconfirmed admission. It cannot be added to a zero-budget trip."
            )
        if any(
            normalized(a["place"]["name"]) == normalized(place["name"])
            for d in plan["days"]
            for a in d["activities"]
            if a["place"]
        ):
            raise ValueError("That place is already in your itinerary. Choose a different place.")
        replacement = next((a for a in activities if a["activity_id"] == intent.activity_id), None)
        if intent.action == "replace_stop" and (not replacement or rest(replacement)):
            raise ValueError("Choose an existing main stop to replace; keep the rest period.")
        new = {
            "activity_id": f"place-{place['id']}-{uuid4().hex[:12]}",
            "place_id": None,
            "sequence_no": 1,
            "title": place["name"],
            "start_time": "09:30",
            "end_time": clock(570 + place["duration"]),
            "travel_minutes_before": None,
            "origin": "user",
            "place": {k: place[k] for k in ["name", "latitude", "longitude"]},
            "notes": (
                f"{place['description']}. Found on OpenStreetMap for your request.\nSource: {place['source']}\nOpening hours and prices need confirmation. Walking time is an estimate."
                if place.get("searched")
                else f"Source: {place['source']}\nIdentity and coordinates checked {place['checked']}. Catalog suggestion; opening hours and current admission need confirmation. Walking time is an unverified estimate."
            )[:1000],
            "costs": [
                {
                    "category": "food",
                    "estimated_amount": None,
                    "estimate_source": f"Meal at {place['name']}; price to confirm"[:100],
                }
                if place.get("searched") and place["tag"] == "Food"
                else {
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
        if replacement:
            activities[activities.index(replacement)] = new
        else:
            activities.append(new)
        if sum(not rest(a) for a in activities) > prefs.pace:
            raise ValueError(
                f"Your pace allows {prefs.pace} main stops per day. Replace or remove a stop before adding another."
            )
        # Do not call compactness proof of an actual walkable route.
        points = [a["place"] for a in activities if not rest(a)]
        if any(p is None or p["latitude"] is None or p["longitude"] is None for p in points):
            raise ValueError("Missing locations prevent checking how compact this day is.")
        radius = 1.0 if prefs.walking == "short" else 2.5
        if any(distance_km(a, b) > radius for i, a in enumerate(points) for b in points[i + 1 :]):
            raise ValueError(
                "That place is too far from this day's other stops. Try a nearby place or another day."
            )
        if not any(rest(a) for a in activities):
            activities.insert(
                1,
                {
                    "activity_id": f"break-{uuid4().hex[:12]}",
                    "place_id": None,
                    "sequence_no": 2,
                    "title": "Lunch, coffee & free time",
                    "start_time": "12:00",
                    "end_time": "13:00",
                    "travel_minutes_before": 0,
                    "origin": "user",
                    "place": None,
                    "notes": "Unbooked downtime; choose a nearby place to rest.",
                    "costs": [
                        {
                            "category": "food",
                            "estimated_amount": None,
                            "estimate_source": "Choose a nearby cafe",
                        }
                    ],
                },
            )
    # Do not move a user's already later start backwards.
    first = original_start
    from .edits import minute

    if minute(first) > minute(prefs.start):
        # Preferences have discrete allowed starts; schedule offset preserves a later start.
        delta = minute(first) - minute(prefs.start)
    else:
        delta = 0
    schedule(activities, prefs)
    if delta:
        for a in activities:
            a["start_time"] = clock(minute(a["start_time"]) + delta)
            a["end_time"] = clock(minute(a["end_time"]) + delta)
        if minute(activities[-1]["end_time"]) > 1110:
            raise ValueError("This change cannot fit before 18:30 with your later start.")
    if "planning" in plan:
        plan["planning"]["routes"] = "estimated"
        plan["planning"].pop("checkedAt", None)
    EditRequest.model_validate(
        {"plan": plan, "day_number": body.day_number, "message": body.message}
    )
    return {
        "kind": "proposal",
        "plan": plan,
        "changes": comparison(
            before, activities, intent.activity_id if intent.action == "replace_stop" else None
        ),
        "message": "Review the updated day. Timings and walking are estimates; current hours and admission still need confirmation.",
    }


def comparison(before, after, replaced=None):
    old = {a["activity_id"]: a for a in before}
    new = {a["activity_id"]: a for a in after}

    def text(a):
        return f"{a['title']} · {a['start_time']}–{a['end_time']}" if a else None

    changes = []
    handled = set()
    if replaced:
        added = [key for key in new if key not in old]
        if len(added) == 1 and replaced in old:
            changes.append(
                {
                    "label": "Replace stop",
                    "before": text(old[replaced]),
                    "after": text(new[added[0]]),
                }
            )
            handled.update([replaced, added[0]])
    for key in dict.fromkeys([*old, *new]):
        if key not in handled and text(old.get(key)) != text(new.get(key)):
            a = old.get(key) or new[key]
            changes.append(
                {
                    "label": a["title"],
                    "before": text(old.get(key)) or "Not in this day",
                    "after": text(new.get(key)) or "Removed",
                }
            )
    return changes
