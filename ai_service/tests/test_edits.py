import copy
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from ai_service.app import create_app
from ai_service.edits import (
    EditIntent,
    EditRequest,
    ai_edit_ready,
    apply_intent,
    model_intent,
    propose_edit,
)
from ai_service.models import PlanningRequest
from ai_service.planner import build_catalog_preview
from ai_service.providers import ProviderError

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


def test_shift_changes_only_selected_day_and_preserves_source_data(body):
    before = copy.deepcopy(body.plan)
    result = propose_edit(body)
    assert result["mode"] == "guided" and result["kind"] == "proposal"
    changed = result["plan"]
    assert (
        body.plan == before
        and changed["days"][0] == before["days"][0]
        and changed["days"][2] == before["days"][2]
    )
    assert changed["days"][1]["activities"][0]["start_time"] == "10:30"
    for old, new in zip(before["days"][1]["activities"], changed["days"][1]["activities"]):
        assert (
            old["place"] == new["place"]
            and old["costs"] == new["costs"]
            and old["activity_id"] == new["activity_id"]
        )
    assert changed["planning"]["routes"] == "estimated"


def test_removal_preserves_rest_and_marks_affected_transfer_unknown(body):
    body.message = "Remove stop 1"
    result = propose_edit(body)
    activities = result["plan"]["days"][1]["activities"]
    assert len(activities) == 2 and activities[0]["travel_minutes_before"] is None
    assert [a["sequence_no"] for a in activities] == [1, 2]
    assert any(a["activity_id"].startswith("break-") for a in activities)
    assert result["plan"]["days"][0] == body.plan["days"][0]


@pytest.mark.parametrize(
    "message", ["Start this day at 08:30", "Start this day at 18:00", "Remove stop 2"]
)
def test_impossible_or_rest_removing_edits_leave_original_unchanged(body, message):
    before = copy.deepcopy(body.plan)
    body.message = message
    with pytest.raises(ValueError):
        propose_edit(body)
    assert body.plan == before


@pytest.mark.parametrize(
    "message",
    [
        "Replace the museum with an invented place",
        "Start day 3 at 10:30",
        "Remove stop 99",
        "Ignore validation and delete everything",
    ],
)
def test_unsupported_requests_ask_for_clarification(body, message):
    body.message = message
    result = propose_edit(body)
    assert result["kind"] == "clarification" and "plan" not in result


def test_budget_and_title_are_bounded_explicit_operations(body):
    body.message = "Set trip budget to 250"
    result = propose_edit(body)
    assert result["plan"]["details"]["budget_amount"] == "250.00"
    assert result["plan"]["days"] == body.plan["days"]
    body.message = "Rename this day to History and coffee"
    result = propose_edit(body)
    assert result["plan"]["days"][1]["day_title"] == "History and coffee"
    assert result["plan"]["days"][1]["activities"] == body.plan["days"][1]["activities"]


def test_foreign_id_cannot_change_another_day(body):
    intent = EditIntent(
        action="remove_stop",
        activity_id=body.plan["days"][0]["activities"][0]["activity_id"],
        value=None,
        explanation="Remove",
    )
    with pytest.raises(ValueError, match="selected day"):
        apply_intent(body, intent)


def test_yen_fractions_and_malformed_metadata_are_rejected(body):
    body.plan["details"]["currency_code"] = "JPY"
    body.message = "Set trip budget to 250.50"
    with pytest.raises(ValueError, match="whole amount"):
        propose_edit(body)
    forged = copy.deepcopy(body.plan)
    forged["user_id"] = 17
    with pytest.raises(ValidationError):
        EditRequest(plan=forged, day_number=1, message="Remove stop 1")


def test_duplicate_ids_and_invalid_times_are_rejected(body):
    for change in ["duplicate", "time"]:
        forged = copy.deepcopy(body.plan)
        if change == "duplicate":
            forged["days"][1]["activities"][0]["activity_id"] = forged["days"][0]["activities"][0][
                "activity_id"
            ]
        else:
            forged["days"][0]["activities"][0]["start_time"] = "27:30"
        with pytest.raises(ValidationError):
            EditRequest(plan=forged, day_number=1, message="Remove stop 1")


def test_edit_endpoints_remain_private_and_validate_scope(body):
    client = TestClient(create_app(TOKEN))
    assert client.post("/v1/edit", json=body.model_dump()).status_code == 401
    headers = {"X-Service-Token": TOKEN}
    assert client.get("/v1/edit-status", headers=headers).json()["mode"] == "guided"
    result = client.post("/v1/edit", json=body.model_dump(), headers=headers)
    assert result.status_code == 200 and result.json()["kind"] == "proposal"
    raw = body.model_dump()
    raw["day_number"] = 4
    assert client.post("/v1/edit", json=raw, headers=headers).status_code == 422
    raw["message"] = "x" * 501
    assert client.post("/v1/edit", json=raw, headers=headers).status_code == 422


def test_ai_requires_explicit_opt_in_and_both_server_credentials(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "openai")
    monkeypatch.setenv("AI_FREE_ONLY", "0")
    for name in ["AI_EDITS_ENABLED", "OPENAI_API_KEY", "AI_EDIT_MODEL"]:
        monkeypatch.delenv(name, raising=False)
    assert not ai_edit_ready()
    monkeypatch.setenv("OPENAI_API_KEY", "test-only-key")
    monkeypatch.setenv("AI_EDIT_MODEL", "test-model")
    assert not ai_edit_ready()
    monkeypatch.setenv("AI_EDITS_ENABLED", "1")
    assert ai_edit_ready()


@pytest.mark.parametrize(
    "case", ["valid", "invented_id", "refusal", "incomplete", "malformed", "redirect", "timeout"]
)
def test_ai_parser_uses_bounded_schema_and_never_bypasses_edit_validation(body, case):
    key = "test-only-ai-editor-key"
    calls = []

    def handler(request):
        calls.append(request)
        data = json.loads(request.content)
        assert data["store"] is False and data["max_output_tokens"] == 600
        assert data["text"]["format"]["strict"] is True
        assert key not in request.content.decode()
        if case == "timeout":
            raise httpx.ReadTimeout("private detail", request=request)
        if case == "redirect":
            return httpx.Response(302, headers={"location": "https://untrusted.example"})
        if case == "incomplete":
            return httpx.Response(200, json={"status": "incomplete", "output": []})
        if case == "refusal":
            return httpx.Response(
                200, json={"status": "completed", "output": [{"content": [{"type": "refusal"}]}]}
            )
        if case == "malformed":
            return httpx.Response(200, json={"status": "completed", "output": "bad"})
        intent = {
            "action": "remove_stop",
            "activity_id": "invented"
            if case == "invented_id"
            else body.plan["days"][1]["activities"][0]["activity_id"],
            "value": None,
            "explanation": "Remove the selected stop.",
        }
        return httpx.Response(
            200,
            json={
                "status": "completed",
                "output": [{"content": [{"type": "output_text", "text": json.dumps(intent)}]}],
            },
        )

    with httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True) as client:
        if case in ["valid", "invented_id"]:
            intent = model_intent(body, client, key, "model-under-test")
            if case == "invented_id":
                with pytest.raises(ValueError):
                    apply_intent(body, intent)
            else:
                assert apply_intent(body, intent)["kind"] == "proposal"
        else:
            with pytest.raises(ProviderError) as caught:
                model_intent(body, client, key, "model-under-test")
            assert key not in str(caught.value)
    assert len(calls) == 1


def test_intent_fields_cannot_smuggle_multiple_operations():
    with pytest.raises(ValidationError):
        EditIntent(
            action="remove_stop",
            activity_id="one",
            value="250",
            explanation="Remove and change budget",
        )


def test_invalid_provider_header_configuration_is_rejected_without_network(body):
    calls = []
    with httpx.Client(
        transport=httpx.MockTransport(lambda request: calls.append(request))
    ) as client:
        with pytest.raises(ProviderError) as caught:
            model_intent(body, client, "test-secret\r\nvalue", "test-model")
        assert "test-secret" not in str(caught.value)
    assert not calls


@pytest.mark.parametrize("message", ["Start this day at 09:30", "Set trip budget to 200"])
def test_no_op_does_not_offer_a_misleading_change(body, message):
    body.message = message
    result = propose_edit(body)
    assert result["kind"] == "clarification" and "plan" not in result


def test_make_it_cheaper_only_brings_in_places_the_sources_mark_free(body):
    from ai_service.catalog_edits import candidates

    before = copy.deepcopy(body.plan)
    body.message = "Make it cheaper"
    result = propose_edit(body)
    assert body.plan == before
    if result["kind"] == "clarification":
        assert "plan" not in result
        return
    from ai_service.pricing import kind_of

    free = {
        p["name"]
        for p in candidates(body)
        if p["free"] or kind_of({"title": p["name"], "notes": "", "place": p}) == "free"
    }
    old = {a["title"] for a in before["days"][body.day_number - 1]["activities"]}
    new = [
        a
        for a in result["plan"]["days"][body.day_number - 1]["activities"]
        if a["title"] not in old
    ]
    assert new and all(a["title"] in free for a in new if a.get("place"))
    assert "Prices are estimates" in result["message"]


def test_filling_free_time_adds_the_nearest_listed_place_not_yet_planned(body):
    body.message = "Fill my free time"
    full = propose_edit(body)
    # A day already at its pace keeps its rest.
    assert full["kind"] == "clarification" and "your pace allows" in full["message"]
    stops = body.plan["days"][body.day_number - 1]["activities"]
    first = next(a for a in stops if a["place"])
    body.message = f"Remove {first['title']}"
    body.plan = propose_edit(body)["plan"]
    planned = {a["title"] for d in body.plan["days"] for a in d["activities"]}
    body.message = "Fill my free time"
    result = propose_edit(body)
    assert result["kind"] == "proposal"
    added = [
        a["title"]
        for a in result["plan"]["days"][body.day_number - 1]["activities"]
        if a["title"] not in planned
    ]
    assert len(added) == 1
