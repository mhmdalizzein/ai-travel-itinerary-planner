"""What's near the traveller right now, from OpenStreetMap: a few everyday needs.

The location arrives once for this search and is not stored. Results are matched on their
OpenStreetMap type, never on the name alone, and "open now" comes only from listed hours.
"""

from datetime import date
from typing import Literal

from pydantic import Field

from . import local_places
from .hours import open_during
from .models import StrictModel
from .planner import distance_km

# kind -> (search words, accepted OpenStreetMap types, name for places without one)
KINDS = {
    "cafe": ("cafe", {"cafe"}, "Café"),
    "restaurant": ("restaurant", {"restaurant", "fast_food"}, "Restaurant"),
    "pharmacy": ("pharmacy", {"pharmacy", "chemist"}, "Pharmacy"),
    "toilets": ("toilets", {"toilets"}, "Public toilets"),
    "atm": ("atm", {"atm", "bank"}, "Cash machine"),
    "supermarket": ("supermarket", {"supermarket", "convenience"}, "Shop"),
}


class NearbyRequest(StrictModel):
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    kind: Literal["cafe", "restaurant", "pharmacy", "toilets", "atm", "supermarket"]
    date: date
    minute: int = Field(strict=True, ge=0, le=1439)


def nearby(body: NearbyRequest, client):
    words, types, fallback = KINDS[body.kind]
    here = {"latitude": body.latitude, "longitude": body.longitude}
    found = []
    for item in local_places._search(words, body.latitude, body.longitude, 0.009, client):
        if not isinstance(item, dict) or item.get("type") not in types:
            continue
        try:
            lat, lon = float(item["lat"]), float(item["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        km = distance_km(here, {"latitude": lat, "longitude": lon})
        if km > 1.2:
            continue
        tags = item.get("extratags") if isinstance(item.get("extratags"), dict) else {}
        hours = tags.get("opening_hours") if isinstance(tags.get("opening_hours"), str) else None
        name = item.get("name") if isinstance(item.get("name"), str) and item.get("name") else ""
        osm_type, osm_id = item.get("osm_type"), item.get("osm_id")
        found.append(
            {
                "name": (name or fallback)[:120],
                "latitude": lat,
                "longitude": lon,
                "distance_m": round(km * 1000),
                # Straight line x 1.3 at 4.8 km/h, like the itinerary's estimates.
                "walk_minutes": max(1, round(km * 1.3 / 4.8 * 60)),
                "open_now": open_during(hours, body.date, body.minute, body.minute + 1)
                if hours
                else None,
                "hours": hours[:120] if hours else None,
                "source": f"https://www.openstreetmap.org/{osm_type}/{osm_id}"
                if osm_type in ("node", "way", "relation") and isinstance(osm_id, int)
                else None,
            }
        )
    # Closest first, but a place listed as closed goes after the open or unknown ones.
    found.sort(key=lambda p: (p["open_now"] is False, p["distance_m"]))
    return {"places": found[:6], "source": "OpenStreetMap"}
