"""Change where the traveller stays: every day's first walk is re-estimated from the new base."""

from __future__ import annotations

import copy

from pydantic import Field, ValidationError

from .edits import EditRequest, clock, minute
from .geography import resolve_stay
from .models import StrictModel
from .planner import LONG_WALK, destination_center, stay_leg, walk_minutes


class StayChange(StrictModel):
    plan: dict
    query: str = Field(min_length=3, max_length=150)


def _point(place):
    if not isinstance(place, dict):
        return None
    lat, lon = place.get("latitude"), place.get("longitude")
    if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
        return {"latitude": float(lat), "longitude": float(lon)}
    return None


def change_stay(body: StayChange, client=None):
    plan = body.plan
    try:
        EditRequest.model_validate({"plan": plan, "day_number": 1, "message": "stay"})
    except ValidationError as error:
        raise ValueError("This trip couldn't be read. Reload it and try again.") from error
    destination = plan["details"]["destination"]
    city = {
        "destination_id": destination.get("destination_id"),
        "city_name": destination["city_name"],
        "country_code": destination["country_code"],
        **{k: destination[k] for k in ("latitude", "longitude") if k in destination},
    }
    center = destination_center(city)
    if center is None:
        raise ValueError("This trip's destination has no map position, so a stay can't be checked.")
    stay = resolve_stay(body.query, {**city, **center}, client)
    changed = copy.deepcopy(plan)
    planning = changed.setdefault(
        "planning",
        {"method": "curated", "routes": "estimated", "preferences": None},
    )
    preferences = planning.get("preferences")
    if not isinstance(preferences, dict):
        raise ValueError(
            "This trip was made without planning answers. Plan it again with a place to stay."
        )
    before = preferences.get("stay")
    if before and before.get("label") == stay["label"]:
        return {"kind": "clarification", "message": f"You're already staying at {stay['label']}."}
    preferences["stay"] = stay
    changes = [
        {
            "label": "Place to stay",
            "before": before["label"] if before else "Not set",
            "after": stay["label"],
        }
    ]
    for number, day in enumerate(changed["days"], start=1):
        if not day["activities"]:
            continue
        first = day["activities"][0]
        place = _point(first.get("place"))
        if place is None:
            continue
        old = first.get("travel_minutes_before")
        new = stay_leg(stay, place)
        how = "min walk" if walk_minutes(stay, place) <= LONG_WALK else "min by bus, train or taxi"
        if before and old:
            # Switching hotels keeps the time the traveller leaves; stops move by the walk change.
            leave = minute(first["start_time"]) - old
            shift = -(-(leave + new) // 5) * 5 - minute(first["start_time"])
        else:
            # A first hotel keeps the planned stop times; the traveller leaves earlier.
            shift = 0
        if shift > 0 and minute(day["activities"][-1]["end_time"]) + shift > 18 * 60 + 30:
            raise ValueError(
                f"From there, day {number} would end after 18:30. Ask to remove a stop that day first."
            )
        for activity in day["activities"]:
            activity["start_time"] = clock(minute(activity["start_time"]) + shift)
            activity["end_time"] = clock(minute(activity["end_time"]) + shift)
        first["travel_minutes_before"] = new
        changes.append(
            {
                "label": f"Day {number}: {first['title']}",
                "before": f"{old} min walk" if old else "Walk not estimated",
                "after": f"{new} {how} (estimate), leave by "
                f"{clock(minute(first['start_time']) - new)}, starts {first['start_time']}",
            }
        )
    planning["routes"] = "estimated"
    planning.pop("checkedAt", None)
    try:
        EditRequest.model_validate({"plan": changed, "day_number": 1, "message": "stay"})
    except ValidationError as error:
        raise ValueError("The new schedule couldn't be checked. Your trip is unchanged.") from error
    return {
        "kind": "proposal",
        "plan": changed,
        "changes": changes,
        "message": "Here's your trip from the new place to stay. Each day starts and ends there; travel times are estimates.",
        "mode": "guided",
    }
