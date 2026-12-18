import copy

import pytest
from fastapi.testclient import TestClient

from ai_service.models import PlanningRequest
from ai_service.planner import build_catalog_preview, stay_leg
from ai_service.stay_edit import StayChange, change_stay
from ai_service.tests.test_planning import minutes, payload  # noqa: F401
from ai_service.tests.test_stay import ARTEMIDE, client

TERMINI_HOTEL = {
    **ARTEMIDE,
    "display_name": "Hotel Diana, 36, Via Principe Amedeo, Esquilino, Rome, Italy",
    "lat": "41.8992",
    "lon": "12.4997",
    "osm_id": 99,
}


def trip(payload):  # noqa: F811
    plan = build_catalog_preview(PlanningRequest.model_validate(copy.deepcopy(payload)))
    return {"id": "trip-1", "title": "Rome", "source": "manual", **plan}


def test_a_new_stay_reestimates_each_first_walk_and_keeps_the_departure(payload):  # noqa: F811
    plan = trip(payload)
    with client([TERMINI_HOTEL]) as c:
        result = change_stay(StayChange(plan=plan, query="Hotel Diana"), c)
    assert result["kind"] == "proposal"
    changed = result["plan"]
    stay = changed["planning"]["preferences"]["stay"]
    assert stay["label"] == "Hotel Diana, 36, Via Principe Amedeo"
    assert result["changes"][0] == {
        "label": "Place to stay",
        "before": "Not set",
        "after": stay["label"],
    }
    for before, after in zip(plan["days"], changed["days"]):
        first, was = after["activities"][0], before["activities"][0]
        assert first["travel_minutes_before"] == stay_leg(stay, first["place"])
        # A first hotel keeps the planned times.
        assert first["start_time"] == was["start_time"]
        # Stops keep their order, lengths and gaps.
        assert [a["activity_id"] for a in after["activities"]] == [
            a["activity_id"] for a in before["activities"]
        ]
        assert [minutes(a["end_time"]) - minutes(a["start_time"]) for a in after["activities"]] == [
            minutes(a["end_time"]) - minutes(a["start_time"]) for a in before["activities"]
        ]
    assert plan["planning"]["preferences"].get("stay") is None  # input untouched


def test_switching_hotels_keeps_the_departure_and_moves_the_stops(payload):  # noqa: F811
    plan = trip(payload)
    with client([TERMINI_HOTEL]) as c:
        plan = change_stay(StayChange(plan=plan, query="Hotel Diana"), c)["plan"]
    with client([ARTEMIDE]) as c:
        moved = change_stay(StayChange(plan=plan, query="Hotel Artemide"), c)["plan"]
    for before, after in zip(plan["days"], moved["days"]):
        was, now = before["activities"][0], after["activities"][0]
        leave = minutes(was["start_time"]) - was["travel_minutes_before"]
        assert minutes(now["start_time"]) == -(-(leave + now["travel_minutes_before"]) // 5) * 5


def test_the_same_stay_again_is_a_clarification(payload):  # noqa: F811
    plan = trip(payload)
    with client([TERMINI_HOTEL]) as c:
        plan = change_stay(StayChange(plan=plan, query="Hotel Diana"), c)["plan"]
    with client([TERMINI_HOTEL]) as c:
        again = change_stay(StayChange(plan=plan, query="Hotel Diana"), c)
    assert again["kind"] == "clarification"


def test_a_day_that_would_run_late_is_refused(payload):  # noqa: F811
    plan = trip(payload)
    with client([TERMINI_HOTEL]) as c:
        plan = change_stay(StayChange(plan=plan, query="Hotel Diana"), c)["plan"]
    last = plan["days"][0]["activities"][-1]
    shift = 18 * 60 + 30 - minutes(last["end_time"])
    for activity in plan["days"][0]["activities"]:
        for key in ("start_time", "end_time"):
            m = minutes(activity[key]) + shift
            activity[key] = f"{m // 60:02d}:{m % 60:02d}"
    far = {
        **TERMINI_HOTEL,
        "display_name": "Far Inn, 1, Via Lontana, Rome",
        "lat": "41.95",
        "lon": "12.55",
    }
    with client([far]) as c:
        with pytest.raises(ValueError, match="after 18:30"):
            change_stay(StayChange(plan=plan, query="Somewhere far"), c)


def test_endpoint_turns_several_matches_into_a_question(payload, monkeypatch):  # noqa: F811
    import ai_service.app as app_module
    from ai_service.geography import AmbiguousPlace

    def ambiguous(*_):
        raise AmbiguousPlace("Which?", ["Hotel A, Rome", "Hotel B, Rome"])

    monkeypatch.setattr(app_module, "change_stay", ambiguous)
    token = "stay-edit-private-test-service-token-with-more-than-32-characters"
    api = TestClient(app_module.create_app(token))
    body = {"plan": trip(payload), "query": "hotel"}
    assert api.post("/v1/stay/change", json=body).status_code == 401
    reply = api.post("/v1/stay/change", json=body, headers={"X-Service-Token": token}).json()
    assert reply["kind"] == "clarification"
    assert "Hotel A, Rome; Hotel B, Rome" in reply["message"]


FRASCATI = {
    "destination_id": 77,
    "city_name": "Frascati",
    "country_code": "IT",
    "timezone_name": "Europe/Rome",
    "latitude": 41.8085,
    "longitude": 12.6797,
}


def two_cities(payload):  # noqa: F811
    plan = trip(payload)
    plan["planning"]["preferences"]["cities"] = [{"destination": FRASCATI, "days": 1}]
    return plan


def test_a_named_city_gets_the_new_hotel_and_only_its_days_move(payload):  # noqa: F811
    plan = two_cities(payload)
    with client([TERMINI_HOTEL]) as c:
        result = change_stay(
            StayChange(plan=plan, query="Hotel Diana in Frascati", day_number=1), c
        )
    changed = result["plan"]
    prefs = changed["planning"]["preferences"]
    assert prefs["cities"][0]["stay"]["label"].startswith("Hotel Diana")
    assert prefs.get("stay") is None
    assert result["changes"][0]["label"] == "Place to stay in Frascati"
    assert changed["days"][:2] == plan["days"][:2]
    assert changed["days"][2]["activities"][0]["travel_minutes_before"] == stay_leg(
        prefs["cities"][0]["stay"], changed["days"][2]["activities"][0]["place"]
    )


def test_without_a_city_name_the_day_decides(payload):  # noqa: F811
    plan = two_cities(payload)
    with client([TERMINI_HOTEL]) as c:
        first = change_stay(StayChange(plan=plan, query="Hotel Diana", day_number=2), c)
        last = change_stay(StayChange(plan=plan, query="Hotel Diana", day_number=3), c)
    assert first["plan"]["planning"]["preferences"]["stay"]["label"].startswith("Hotel Diana")
    assert "stay" not in first["plan"]["planning"]["preferences"]["cities"][0]
    assert first["plan"]["days"][2] == plan["days"][2]
    assert last["plan"]["planning"]["preferences"]["cities"][0]["stay"]
    assert last["plan"]["planning"]["preferences"].get("stay") is None
