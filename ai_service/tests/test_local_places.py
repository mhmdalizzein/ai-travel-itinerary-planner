import types

import httpx
import pytest

from ai_service import local_places
from ai_service.discovery import discover_places
from ai_service.local_places import add_meals, free_phrases, interest_places, wanted_categories

LAT, LON = 33.8833, 35.5333  # Dekwaneh, a Beirut suburb with no famous sights of its own


def hit(name, category, kind, lat=LAT, lon=LON, osm_id=1, **tags):
    return {
        "osm_type": "node",
        "osm_id": osm_id,
        "lat": str(lat),
        "lon": str(lon),
        "category": category,
        "type": kind,
        "name": name,
        "display_name": f"{name}, Mar Mikhael, Beirut, Lebanon",
        "namedetails": {"name": name},
        "extratags": tags,
    }


def no_landmarks():
    """Wikidata and Wikipedia know nothing nearby."""

    def handler(request):
        if "wikidata" in request.url.host:
            return httpx.Response(200, json={"results": {"bindings": []}})
        return httpx.Response(200, json={"query": {"pages": []}})

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_interests_name_categories_and_anything_else_is_searched_as_written():
    keys = [c["key"] for c in wanted_categories("Restaurants, good coffee and golf!")]
    assert keys == ["restaurant", "cafe", "golf"]
    assert free_phrases("golf, paintball and an escape room") == ["paintball", "escape room"]
    assert free_phrases("history and ancient churches") == []


def test_a_suburb_without_famous_sights_still_gets_named_local_places(map_search):
    map_search.answers["golf course"] = [
        hit("The Golf Club of Lebanon", "leisure", "golf_course", lat=33.85, osm_id=5)
    ]
    map_search.answers["cafe"] = [
        hit("Chain Coffee", "amenity", "cafe", osm_id=6, brand="Chain"),
        hit(
            "Kalei Coffee",
            "amenity",
            "cafe",
            osm_id=7,
            website="https://kalei.example",
            opening_hours="Mo-Su 08:00-20:00",
        ),
        hit("A Bank", "amenity", "bank", osm_id=8),  # not a café: dropped
    ]
    map_search.answers["paintball"] = [
        hit("Beirut Paintball", "leisure", "sports_centre", osm_id=9)
    ]
    dest = types.SimpleNamespace(
        latitude=LAT, longitude=LON, city_name="Dekwaneh", country_name="Lebanon", country_code="LB"
    )
    with no_landmarks() as c:
        places = discover_places(dest, "coffee, golf and paintball", "", c)
    names = [p["name"] for p in places]
    assert "The Golf Club of Lebanon" in names and "Beirut Paintball" in names
    assert names.index("Kalei Coffee") < names.index("Chain Coffee")  # local, documented first
    assert "A Bank" not in names
    golf = next(p for p in places if p["name"] == "The Golf Club of Lebanon")
    assert golf["source"] == "https://www.openstreetmap.org/node/5" and golf["duration"] == 180
    assert not any(k.startswith("_") for k in golf)


def test_written_exclusions_remove_map_places_too(map_search):
    map_search.answers["cafe"] = [
        hit("Starbucks Hamra", "amenity", "cafe"),
        hit("Kalei Coffee", "amenity", "cafe", osm_id=2),
    ]
    with httpx.Client() as c:
        names = [p["name"] for p in interest_places(LAT, LON, "coffee", "no starbucks", c)]
    assert names == ["Kalei Coffee"]


def test_each_lunch_names_a_nearby_restaurant_without_repeating(map_search):
    near = hit(
        "Al Falamanki", "amenity", "restaurant", lat=LAT + 0.002, osm_id=11, cuisine="lebanese"
    )
    far = hit(
        "Across Town Grill",
        "amenity",
        "restaurant",
        lat=LAT + 0.012,
        osm_id=12,
        wikidata="Q1",
        website="https://x.example",
    )
    other = hit("Tawlet", "amenity", "restaurant", lat=LAT + 0.003, osm_id=13)
    map_search.answers["restaurant"] = [far, near, other]

    def day(start):
        sight = {"title": "Sight", "place": {"name": "Sight", "latitude": LAT, "longitude": LON}}
        lunch = {
            "title": "Lunch, coffee & free time",
            "place": None,
            "start_time": start,
            "notes": "",
            "costs": [{"category": "food", "estimated_amount": None, "estimate_source": ""}],
        }
        return {"activities": [sight, lunch]}

    plan = {"days": [day("12:00"), day("10:30")]}
    with httpx.Client() as c:
        add_meals(plan, c, "lebanese food")
    first, second = (d["activities"][1] for d in plan["days"])
    assert first["title"] == "Lunch at Al Falamanki"
    assert "lebanese cuisine" in first["notes"] and "openstreetmap.org/node/11" in first["notes"]
    assert "No table is booked" in first["notes"]
    assert second["title"] == "Free time, then lunch at Tawlet"  # not the same place twice
    assert first["place"] is None  # lunch stays a break, not a numbered sight


def test_a_map_outage_leaves_the_plain_lunch_break(monkeypatch):
    def down(*a, **k):
        raise local_places.ProviderError("down")

    monkeypatch.setattr(local_places, "_search", down)
    plan = {
        "days": [
            {
                "activities": [
                    {
                        "title": "Sight",
                        "place": {"name": "Sight", "latitude": LAT, "longitude": LON},
                    },
                    {
                        "title": "Lunch, coffee & free time",
                        "place": None,
                        "start_time": "12:00",
                        "notes": "",
                        "costs": [],
                    },
                ]
            }
        ]
    }
    with httpx.Client() as c:
        add_meals(plan, c)
    assert plan["days"][0]["activities"][1]["title"] == "Lunch, coffee & free time"


@pytest.mark.parametrize("name", ["Restaurant", "cafe", ""])
def test_unnamed_or_generic_places_are_skipped(map_search, name):
    map_search.answers["cafe"] = [hit(name, "amenity", "cafe")]
    with httpx.Client() as c:
        assert interest_places(LAT, LON, "coffee", "", c) == []
