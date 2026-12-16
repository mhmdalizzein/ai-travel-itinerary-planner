import copy
import json
from pathlib import Path

import pytest

from ai_service.edits import (
    EditIntent,
    EditRequest,
    apply_intent,
    guided_intent,
    propose_edit,
)
from ai_service.models import PlanningRequest
from ai_service.planner import build_catalog_preview

TOKEN = "test-only-private-service-token-for-edit-tests-2026"
ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def body(monkeypatch):
    monkeypatch.delenv("AI_EDITS_ENABLED", raising=False)
    catalog = json.loads((ROOT / "frontend/src/demo/catalog.json").read_text(encoding="utf-8"))
    city = next(c for c in catalog["destinations"] if c["city_name"] == "Rome")
    interests = [i for i in catalog["interests"] if i["name"] == "History"]
    request = PlanningRequest.model_validate(
        {
            "details": {
                "destination": city,
                "start_date": "2027-04-12",
                "end_date": "2027-04-14",
                "day_count": 3,
                "budget_amount": "200.00",
                "currency_code": "EUR",
                "interests": interests,
                "traveler_count": 1,
            },
            "preferences": {
                "focus": ["History"],
                "pace": 2,
                "start": "09:30",
                "walking": "walk",
                "avoid": [],
                "exclude": "",
            },
        }
    )
    return EditRequest(
        plan=build_catalog_preview(request), day_number=2, message="Start this day at 10:30"
    )


def test_named_removal_and_day_prefix_preserve_other_days(body):
    body.message = "In day 2 remove Pantheon"
    before = copy.deepcopy(body.plan)
    result = propose_edit(body)
    assert result["kind"] == "proposal"
    assert not any("Pantheon" in a["title"] for a in result["plan"]["days"][1]["activities"])
    assert result["plan"]["days"][0] == before["days"][0]
    assert body.plan == before


def test_replacement_uses_catalog_and_invalidates_routes(body):
    body.message = "Replace stop 1 with Trevi Fountain"
    result = propose_edit(body)
    assert result["kind"] == "proposal"
    day = result["plan"]["days"][1]
    assert day["activities"][0]["title"] == "Trevi Fountain"
    assert "wikipedia.org" in day["activities"][0]["notes"]
    assert result["plan"]["planning"]["routes"] == "estimated"
    assert any(a["activity_id"].startswith("break-") for a in day["activities"])


def test_add_obeys_pace_duplicate_and_distance_constraints(body):
    body.message = "Add Trevi Fountain"
    with pytest.raises(ValueError, match="pace"):
        propose_edit(body)
    body.message = "Add Colosseum"
    with pytest.raises(ValueError, match="already"):
        propose_edit(body)
    body.plan["planning"]["preferences"]["walking"] = "short"
    body.message = "Replace stop 1 with Janiculum"
    with pytest.raises(ValueError, match="too far"):
        propose_edit(body)


def test_add_to_empty_day_includes_rest(body):
    body.plan["days"][1]["activities"] = []
    body.message = "Add Trevi Fountain"
    day = propose_edit(body)["plan"]["days"][1]
    assert len(day["activities"]) == 2
    assert day["activities"][0]["title"] == "Trevi Fountain"
    assert day["activities"][1]["place"] is None


def test_less_walking_reduces_estimate_and_keeps_rest_and_other_days(body):
    from ai_service.catalog_edits import route_distance

    body.message = "Less walking"
    result = propose_edit(body)
    assert route_distance(result["plan"]["days"][1]["activities"]) < route_distance(
        body.plan["days"][1]["activities"]
    )
    assert result["plan"]["days"][2] == body.plan["days"][2]
    assert any(
        a["activity_id"].startswith("break-") for a in result["plan"]["days"][1]["activities"]
    )


def test_replacement_preserves_later_start_and_rejects_excluded_places(body):
    body.message = "Start this day at 10:30"
    body.plan = propose_edit(body)["plan"]
    body.message = "Replace stop 1 with Trevi Fountain"
    assert propose_edit(body)["plan"]["days"][1]["activities"][0]["start_time"] == "10:30"
    body.plan["planning"]["preferences"]["exclude"] = "Trevi"
    with pytest.raises(ValueError, match="skip"):
        propose_edit(body)


def test_model_cannot_invent_replacement_ids_or_replace_break(body):
    for action, activity, value in [
        ("add_stop", None, "invented"),
        (
            "replace_stop",
            next(
                a["activity_id"]
                for a in body.plan["days"][1]["activities"]
                if a["activity_id"].startswith("break-")
            ),
            "Q185382",
        ),
    ]:
        with pytest.raises(ValueError):
            apply_intent(
                body,
                EditIntent(action=action, activity_id=activity, value=value, explanation="Test"),
            )


def test_trip_title_edit_preserves_all_days(body):
    body.message = "Rename trip to My summer visit"
    result = propose_edit(body)
    assert result["plan"]["title"] == "My summer visit"
    assert result["plan"]["days"] == body.plan["days"]


@pytest.mark.parametrize(
    "message", ["I’m tired: make day {n} easier", "we are exhausted", "make today more relaxed"]
)
def test_feeling_tired_takes_the_least_walking_route(body, message):
    body.message = message.format(n=body.day_number)
    assert guided_intent(body).action == "less_walking"


def _lock(plan, activity_id, mode):
    plan["planning"]["preferences"]["locks"] = {activity_id: mode}


def test_removing_or_moving_a_locked_stop_is_refused_with_the_reason(body):
    from ai_service.day_frame import around_edit
    from ai_service.locks import LockConflict

    stops = body.plan["days"][1]["activities"]
    _lock(body.plan, stops[0]["activity_id"], "time")
    body.message = "Remove stop 1"
    with pytest.raises(LockConflict, match=f"remove {stops[0]['title']}.*which you locked"):
        around_edit(propose_edit)(body)
    body.message = "Start this day at 10:30"
    with pytest.raises(LockConflict, match="move .* from"):
        around_edit(propose_edit)(body)
    # A "keep it" lock allows the time to change.
    _lock(body.plan, stops[0]["activity_id"], "place")
    assert around_edit(propose_edit)(body)["plan"]["days"][1]["activities"][0]["start_time"] == (
        "10:30"
    )


def test_feeling_tired_never_removes_a_locked_stop(body):
    from ai_service.catalog_edits import rest

    mains = [a for a in body.plan["days"][1]["activities"] if not rest(a)]
    body.message = "Less walking"
    removed_unlocked = {a["activity_id"] for a in mains} - {
        a["activity_id"] for a in propose_edit(body)["plan"]["days"][1]["activities"]
    }
    _lock(body.plan, next(iter(removed_unlocked)), "place")
    result = propose_edit(body)
    ids = {a["activity_id"] for a in result.get("plan", body.plan)["days"][1]["activities"]}
    assert next(iter(removed_unlocked)) in ids
