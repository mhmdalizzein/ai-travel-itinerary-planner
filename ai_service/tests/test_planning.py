import copy
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from ai_service.app import create_app
from ai_service.models import PlanningRequest
from ai_service.planner import PlanningError, build_catalog_preview, distance_km

ROOT = Path(__file__).resolve().parents[2]
CATALOG = json.loads((ROOT / "frontend/src/demo/catalog.json").read_text(encoding="utf-8"))
TOKEN = "test-only-private-token-not-a-credential-2026"


def minutes(value):
    return sum(int(p) * f for p, f in zip(value.split(":"), [60, 1]))


@pytest.fixture
def payload():
    city = copy.deepcopy(next(c for c in CATALOG["destinations"] if c["destination_id"] == 6))
    interests = [i for i in CATALOG["interests"] if i["name"] in ["History", "Art"]]
    return {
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
            "focus": [i["name"] for i in interests],
            "pace": 2,
            "start": "09:30",
            "walking": "walk",
            "avoid": [],
            "exclude": "",
        },
    }


@pytest.mark.parametrize("city", CATALOG["destinations"])
def test_all_cities_have_compact_source_backed_days_and_valid_schedule(payload, city):
    payload["details"]["destination"] = city
    for pace in [2, 3]:
        for start in ["08:30", "09:30", "10:30"]:
            for walking in ["walk", "short"]:
                payload["preferences"].update(pace=pace, start=start, walking=walking)
                plan = build_catalog_preview(PlanningRequest.model_validate(payload))
                assert len(plan["days"]) == 3
                ids = set()
                for day in plan["days"]:
                    main = [a for a in day["activities"] if a["place"]]
                    assert 1 <= len(main) <= pace
                    assert day["activities"][0]["start_time"] == start
                    assert day["activities"][-1]["end_time"] <= "18:30"
                    assert any(a["title"] == "Lunch, coffee & free time" for a in day["activities"])
                    previous = None
                    for index, activity in enumerate(day["activities"]):
                        assert activity["activity_id"] not in ids
                        ids.add(activity["activity_id"])
                        assert activity["sequence_no"] == index + 1
                        assert activity["start_time"] < activity["end_time"]
                        if previous:
                            assert minutes(activity["start_time"]) - minutes(
                                previous["end_time"]
                            ) >= (activity["travel_minutes_before"] or 0)
                        previous = activity
                    for a in main:
                        assert "https://en.wikipedia.org/wiki/" in a["notes"]
                        assert "not live AI" in a["notes"]
                        for b in main:
                            assert (
                                distance_km(a["place"], b["place"])
                                <= (1 if walking == "short" else 2.5) + 1e-9
                            )


def test_negative_constraints_and_zero_budget(payload):
    payload["details"]["budget_amount"] = "0.00"
    payload["preferences"].update(avoid=["Museums"], exclude="Trevi, Pantheon")
    plan = build_catalog_preview(PlanningRequest.model_validate(payload))
    for activity in [a for day in plan["days"] for a in day["activities"] if a["place"]]:
        assert "Trevi" not in activity["title"] and "Pantheon" not in activity["title"]
        assert "Museum" not in activity["title"] and "Farnesina" not in activity["title"]
        assert activity["costs"][0]["estimated_amount"] == "0.00"


def test_excluding_everything_returns_actionable_failure(payload):
    payload["preferences"]["exclude"] = "History,Art,Walking,Nature,Food,Architecture"
    with pytest.raises(PlanningError, match="no matching places"):
        build_catalog_preview(PlanningRequest.model_validate(payload))


def test_extra_days_are_explicitly_open_instead_of_invented(payload):
    payload["details"].update(end_date="2027-04-18", day_count=7)
    plan = build_catalog_preview(PlanningRequest.model_validate(payload))
    assert len(plan["days"]) == 7
    assert all(not day["activities"] for day in plan["days"][3:])


@pytest.mark.parametrize(
    "change",
    [
        lambda p: p["preferences"].update(pace=4),
        lambda p: p["preferences"].update(start="25:00"),
        lambda p: p["preferences"].update(walking="transit"),
        lambda p: p["preferences"].update(focus=["Shopping"]),
        lambda p: p["preferences"].update(avoid=["Museums", "Museums"]),
        lambda p: p["preferences"].update(exclude="x" * 1001),
        lambda p: p["details"].update(end_date="2027-04-11"),
        lambda p: p["details"].update(day_count=5),
        lambda p: p["details"].update(currency_code="FAKE"),
        lambda p: p["details"].update(budget_amount="NaN"),
        lambda p: p["details"]["destination"].update(latitude=float("nan")),
        lambda p: p["details"]["destination"].update(destination_id=True),
        lambda p: p["details"]["destination"].update(timezone_name="Invalid/Zone"),
        lambda p: p.update(places=[{"name": "invented"}]),
    ],
)
def test_strict_contract_rejects_invalid_or_injected_inputs(payload, change):
    change(payload)
    with pytest.raises(ValidationError):
        PlanningRequest.model_validate(payload)


def test_private_api_auth_validation_and_honest_status(payload):
    with TestClient(create_app(TOKEN)) as client:
        assert client.get("/health").json()["status"] == "ok"
        assert client.get("/v1/status").status_code == 401
        assert client.post("/v1/preview", json=payload).status_code == 401
        headers = {"X-Service-Token": TOKEN}
        status = client.get("/v1/status", headers=headers).json()
        assert status == {
            "catalog_preview": True,
            "live_generation": False,
            "training": False,
            "provider": "gemini",
            "free_only": True,
        }
        response = client.post("/v1/preview", headers=headers, json=payload)
        assert response.status_code == 200
        assert response.json()["plan"]["planning"]["routes"] == "estimated"
        payload["preferences"]["pace"] = 500
        response = client.post("/v1/preview", headers=headers, json=payload)
        assert response.status_code == 422
        assert "500" not in response.text and TOKEN not in response.text
        assert client.get("/docs").status_code == 404


def test_service_requires_private_token():
    with pytest.raises(ValueError):
        create_app("")


def test_preferred_interest_starts_the_best_matching_neighborhood(payload):
    nature = next(i for i in CATALOG["interests"] if i["name"] == "Nature")
    payload["details"]["interests"] = [nature]
    payload["preferences"]["focus"] = ["Nature"]
    plan = build_catalog_preview(PlanningRequest.model_validate(payload))
    assert plan["days"][0]["activities"][0]["title"] == "Janiculum"
