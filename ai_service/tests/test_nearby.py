from datetime import date

import pytest

from ai_service.nearby import NearbyRequest, nearby


def result(name, kind, lat, lon, hours=None, osm_id=1):
    tags = {"opening_hours": hours} if hours else {}
    return {
        "name": name,
        "type": kind,
        "lat": str(lat),
        "lon": str(lon),
        "osm_type": "node",
        "osm_id": osm_id,
        "extratags": tags,
    }


def test_nearby_matches_the_type_sorts_by_distance_and_reads_listed_hours(map_search):
    map_search.answers["pharmacy"] = [
        result("Farmacia Lontana", "pharmacy", 41.9030, 12.4769, osm_id=1),  # ~500 m
        result("Farmacia Vicina", "pharmacy", 41.8990, 12.4769, "Mo-Sa 08:00-20:00", 2),
        result("Pharmacy Bar", "bar", 41.8987, 12.4769, osm_id=3),  # wrong type
        result("Farmacia Chiusa", "pharmacy", 41.8988, 12.4769, "Mo-Fr 09:00-13:00", 4),
        result("Far away", "pharmacy", 41.95, 12.4769, osm_id=5),  # over 1.2 km
        result("", "pharmacy", 41.8995, 12.4769, osm_id=6),
    ]
    body = NearbyRequest(
        latitude=41.8986,
        longitude=12.4769,
        kind="pharmacy",
        date=date(2027, 5, 10),  # a Monday
        minute=19 * 60,
    )
    places = nearby(body, None)["places"]
    names = [p["name"] for p in places]
    # Open or unknown first by distance; listed as closed last; wrong type and far away out.
    assert names == ["Farmacia Vicina", "Pharmacy", "Farmacia Lontana", "Farmacia Chiusa"]
    assert places[0]["open_now"] is True and places[0]["hours"] == "Mo-Sa 08:00-20:00"
    assert places[1]["open_now"] is None
    assert places[3]["open_now"] is False
    assert places[0]["source"] == "https://www.openstreetmap.org/node/2"
    assert places[0]["distance_m"] < 100 and places[0]["walk_minutes"] >= 1


def test_nearby_rejects_unknown_kinds():
    with pytest.raises(ValueError):
        NearbyRequest(latitude=0, longitude=0, kind="casino", date=date(2027, 5, 10), minute=0)
