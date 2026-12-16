import copy

import httpx
import pytest
from pydantic import ValidationError

from ai_service.geography import AmbiguousPlace, resolve_stay
from ai_service.models import PlanningRequest
from ai_service.planner import build_catalog_preview, distance_km, stay_leg, walk_minutes
from ai_service.tests.test_planning import minutes, payload  # noqa: F401

ROME = {"city_name": "Rome", "country_code": "IT", "latitude": 41.8919, "longitude": 12.5113}
ARTEMIDE = {
    "lat": "41.9008284",
    "lon": "12.4936066",
    "display_name": "Hotel Artemide, 22, Via Nazionale, Monti, Rome, Italy",
    "osm_type": "node",
    "osm_id": 6782516460,
}


def client(raw, status=200):
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(status, json=raw)

    c = httpx.Client(transport=httpx.MockTransport(handler))
    c.seen = seen
    return c


def test_a_hotel_resolves_inside_the_destination_box():
    with client([ARTEMIDE]) as c:
        stay = resolve_stay("Hotel Artemide", ROME, c)
        params = c.seen[0].url.params
    assert stay == {
        "label": "Hotel Artemide, 22, Via Nazionale",
        "latitude": 41.9008284,
        "longitude": 12.4936066,
        "source_url": "https://www.openstreetmap.org/node/6782516460",
    }
    assert params["bounded"] == "1" and params["countrycodes"] == "it"


def test_distinct_matches_become_choices_and_duplicates_merge():
    twin = {**ARTEMIDE, "osm_type": "way", "osm_id": 1, "lat": "41.9010"}
    other = {
        **ARTEMIDE,
        "display_name": "Termini, Piazza dei Cinquecento, Esquilino, Rome",
        "lat": "41.9016",
        "lon": "12.5007",
        "osm_id": 2,
    }
    with client([ARTEMIDE, twin, other]) as c:
        with pytest.raises(AmbiguousPlace) as caught:
            resolve_stay("hotel", ROME, c)
    assert caught.value.choices == [
        "Hotel Artemide, 22, Via Nazionale",
        "Termini, Piazza dei Cinquecento, Esquilino",
    ]


def test_places_far_from_the_destination_are_ignored():
    far = {**ARTEMIDE, "lat": "48.8584", "lon": "2.2945", "display_name": "Eiffel Tower, Paris"}
    with client([far]) as c:
        with pytest.raises(ValueError, match="near Rome"):
            resolve_stay("Eiffel Tower", ROME, c)


@pytest.mark.parametrize("raw", [{"error": "x"}, [{"lat": "x"}] * 6])
def test_unreadable_lookups_fail_safely(raw):
    with client(raw) as c:
        with pytest.raises(Exception):
            resolve_stay("Hotel Artemide", ROME, c)


def test_each_day_starts_with_a_walk_from_the_stay(payload):  # noqa: F811
    stay = {"label": "Hotel Artemide", "latitude": 41.9008284, "longitude": 12.4936066}
    without = build_catalog_preview(PlanningRequest.model_validate(copy.deepcopy(payload)))
    payload["preferences"]["stay"] = stay
    plan = build_catalog_preview(PlanningRequest.model_validate(payload))
    assert plan["planning"]["preferences"]["stay"]["label"] == "Hotel Artemide"
    for day, plain in zip(plan["days"], without["days"]):
        places = [a for a in day["activities"] if a["place"]]
        first = places[0]
        assert first["travel_minutes_before"] == stay_leg(stay, first["place"])
        # The day still leaves at 09:30; the first visit begins after the walk.
        arrive = minutes("09:30") + first["travel_minutes_before"]
        assert minutes(first["start_time"]) == -(-arrive // 5) * 5
        # The chain starts from whichever end is nearer the hotel.
        assert distance_km(stay, first["place"]) <= distance_km(stay, places[-1]["place"])
        assert {a["title"] for a in places} == {
            a["title"] for a in plain["activities"] if a["place"]
        }


def test_a_stay_far_from_the_destination_is_rejected(payload):  # noqa: F811
    payload["preferences"]["stay"] = {"label": "Paris", "latitude": 48.85, "longitude": 2.35}
    with pytest.raises(ValidationError, match="near the destination"):
        PlanningRequest.model_validate(payload)


def test_the_stay_endpoint_centres_catalog_cities_and_returns_choices(monkeypatch):
    from fastapi.testclient import TestClient

    import ai_service.app as app_module

    seen = {}

    def fake(query, destination):
        seen.update(destination)
        raise AmbiguousPlace("Several places match.", ["A, B", "C, D"])

    monkeypatch.setattr(app_module, "resolve_stay", fake)
    token = "stay-private-test-service-token-with-more-than-32-characters"
    api = TestClient(app_module.create_app(token))
    body = {
        "query": "Termini",
        "destination": {"destination_id": 6, "city_name": "Rome", "country_code": "IT"},
    }
    assert api.post("/v1/stays/resolve", json=body).status_code == 401
    response = api.post("/v1/stays/resolve", json=body, headers={"X-Service-Token": token})
    assert response.status_code == 422
    assert response.json()["error"]["choices"] == ["A, B", "C, D"]
    assert 41.8 < seen["latitude"] < 42.0 and 12.4 < seen["longitude"] < 12.6


def test_a_long_way_from_the_hotel_is_planned_by_transit_not_on_foot():
    hotel = {"latitude": 35.0285, "longitude": 135.7806}  # northern Kyoto
    near = {"latitude": 35.0270, "longitude": 135.7790}
    fushimi = {"latitude": 34.9671, "longitude": 135.7727}
    assert stay_leg(hotel, near) == walk_minutes(hotel, near)
    by_transit = stay_leg(hotel, fushimi)
    assert walk_minutes(hotel, fushimi) > 100
    assert 35 <= by_transit < 60 and by_transit % 5 == 0
