import copy
import json
import threading
import time
from datetime import datetime, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from ai_service.app import create_app
from ai_service.change_requests import propose_changes
from ai_service.edits import EditRequest
from ai_service.generation import generate
from ai_service.jobs import JobError, JobManager, JobStart
from ai_service.models import PlanningRequest
from ai_service.planner import PlanningError
from ai_service.providers import ProviderError

PAGES = [
    {
        "pageid": 30543,
        "title": "Alhambra",
        "description": "Palace and fortress complex in Granada, Spain",
        "coordinates": [{"lat": 37.1775, "lon": -3.59}],
    },
    {
        "pageid": 100,
        "title": "Palace of Charles V",
        "description": "Renaissance palace in Granada",
        "coordinates": [{"lat": 37.1769, "lon": -3.5899}],
    },
    {
        "pageid": 101,
        "title": "Court of the Lions",
        "description": "Palace courtyard in the Alhambra",
        "coordinates": [{"lat": 37.1773, "lon": -3.5895}],
    },
]


@pytest.fixture
def inputs(monkeypatch):
    # Independent mocked provider scenarios must not inherit another test's public-route rate window.
    monkeypatch.setattr("ai_service.generation._last_route", 0.0)
    for k, v in {
        "AI_GENERATION_ENABLED": "1",
        "AI_PROVIDER": "openai",
        "AI_FREE_ONLY": "0",
        "AI_EDITS_ENABLED": "1",
        "AI_MODEL": "model-under-test",
        "AI_EDIT_MODEL": "model-under-test",
        "OPENAI_API_KEY": "test-only-private-key",
    }.items():
        monkeypatch.setenv(k, v)
    return PlanningRequest.model_validate(
        {
            "details": {
                "destination": {
                    "destination_id": 80,
                    "city_name": "Granada",
                    "country_code": "ES",
                    "timezone_name": "Europe/Madrid",
                    "latitude": 37.18817,
                    "longitude": -3.60667,
                },
                "start_date": "2027-04-12",
                "end_date": "2027-04-14",
                "day_count": 3,
                "budget_amount": "400.00",
                "currency_code": "EUR",
                "interests": [{"interest_id": 1, "name": "History"}],
                "traveler_count": 1,
            },
            "preferences": {
                "focus": ["History"],
                "pace": 2,
                "start": "10:00",
                "walking": "walk",
                "avoid": [],
                "exclude": "لا أريد مراكز التسوق",
                "interests_text": "I want history and palaces, not shopping",
                "day_style": "Please keep it relaxed, not busy",
            },
        }
    )


def answer(data):
    return httpx.Response(
        200,
        json={
            "status": "completed",
            "output": [{"content": [{"type": "output_text", "text": json.dumps(data)}]}],
        },
    )


class Provider:
    def __init__(self, variant=None):
        self.events = []
        self.variant = variant
        self.change = None

    def __call__(self, req):
        if req.url.host == "query.wikidata.org":
            return httpx.Response(503)  # these tests cover the Wikipedia backup source
        if req.url.host == "en.wikipedia.org":
            self.events.append("source")
            if self.variant == "source_down":
                return httpx.Response(503, json={})
            return httpx.Response(200, json={"query": {"pages": PAGES}})
        if req.url.host == "routing.openstreetmap.de":
            self.events.append("route")
            if self.variant == "route_down":
                return httpx.Response(503, json={})
            points = [
                [float(v) for v in item.split(",")]
                for item in req.url.path.rsplit("/", 1)[1].split(";")
            ]
            if self.variant == "bad_snap":
                points[0] = [0, 0]
            return httpx.Response(
                200,
                json={
                    "code": "Ok",
                    "waypoints": [{"location": p} for p in points],
                    "routes": [{"legs": [{"duration": 600} for _ in points[1:]]}],
                },
            )
        assert req.url.host == "api.openai.com" and req.url.path == "/v1/responses"
        data = json.loads(req.content)
        assert data["store"] is False and data["text"]["format"]["strict"] is True
        assert req.headers["Authorization"] == "Bearer test-only-private-key"
        assert (
            "password" not in json.dumps(data).lower() and "email" not in json.dumps(data).lower()
        )
        name = data["text"]["format"]["name"]
        self.events.append(name)
        if self.variant == "no_credit":
            return httpx.Response(
                429,
                json={"error": {"code": "insufficient_quota", "message": "test-only-private-key"}},
            )
        if self.variant == "bad_key":
            return httpx.Response(401, json={"error": {"message": "test-only-private-key"}})
        if name == "travel_preferences":
            choices = [
                {"place_id": "wiki-en-30543", "reason": "Fits your palace interest."},
                {"place_id": "wiki-en-100", "reason": "Keeps the palace visits together."},
            ]
            if self.variant == "invented":
                choices[0]["place_id"] = "unknown-place"
            if self.variant == "must_conflict":
                choices.append({"place_id": "wiki-en-101", "reason": "Requested stop."})
            return answer(
                {
                    "choices": choices,
                    "excluded_ids": [],
                    "must_visit_ids": [c["place_id"] for c in choices]
                    if self.variant == "must_conflict"
                    else ["wiki-en-30543"],
                    "skip_terms": ["shopping mall"],
                    "avoid": ["Busy landmarks", "Hills and stairs"]
                    if self.variant in ("invented_avoid", "written_avoid")
                    else [],
                    "pace": 2,
                    "earliest_start": "11:15" if self.variant == "late_preference" else "10:00",
                    "clarification": "Which specific venue must be step-free?"
                    if self.variant == "clarify"
                    else None,
                }
            )
        if name == "itinerary_changes":
            self.change_payload = json.loads(data["input"][1]["content"])
            return answer(self.change)
        assert name == "itinerary_schedule"
        payload = json.loads(data["input"][1]["content"])
        venues = {p["id"]: p for p in payload["evidence"]["venues"]}
        days = []
        for d in payload["evidence"]["days"]:
            at = int(payload["trip"]["preferences"]["start"][:2]) * 60 + int(
                payload["trip"]["preferences"]["start"][3:]
            )
            stops = []
            for n, i in enumerate(d["place_ids"]):
                if n:
                    at += 0 if self.variant == "tight" else 25
                stops.append(
                    {
                        "kind": "main",
                        "place_id": i,
                        "start": f"{at // 60:02d}:{at % 60:02d}",
                        "explanation": "Fits your written interest in palaces.",
                    }
                )
                at += venues[i]["visit_minutes"]
                if n == 0:
                    at += 15
                    stops.append(
                        {
                            "kind": "break",
                            "place_id": None,
                            "start": f"{at // 60:02d}:{at % 60:02d}",
                            "explanation": "Time to rest nearby.",
                        }
                    )
                    at += 60
            days.append(
                {
                    "day_date": d["day_date"],
                    "summary": "Nearby source-listed palaces, with time to rest."
                    if stops
                    else "This day remains open.",
                    "stops": stops,
                }
            )
        if self.variant == "lunch_last":
            first = days[0]["stops"]
            first.append(first.pop(1))  # the model put lunch at the end of the day
        if self.variant == "early":
            days[0]["stops"][0]["start"] = "09:00"
        if self.variant == "invented_schedule":
            days[0]["stops"][0]["place_id"] = "unknown-place"
        return answer({"days": days})


@pytest.fixture
def provider():
    return Provider()


def run(inputs, provider):
    with httpx.Client(transport=httpx.MockTransport(provider)) as c:
        return generate(inputs, client=c)["plan"]


def test_full_grounded_pipeline_orders_sources_selection_routes_assembly_and_preserves_raw_answers(
    inputs, provider
):
    before = inputs.model_dump()
    plan = run(inputs, provider)
    assert provider.events == ["source", "travel_preferences", "route", "itinerary_schedule"]
    assert plan["planning"]["method"] == "ai" and plan["planning"]["routes"] == "checked"
    assert plan["days"][0]["activities"][0]["start_time"] == "10:00"
    assert plan["days"][0]["activities"][-1]["travel_minutes_before"] == 10
    assert plan["planning"]["preferences"]["exclude"] == before["preferences"]["exclude"]
    assert plan["planning"]["preferences"]["resolved_exclusions"] == ["shopping mall"]
    assert all(
        a["costs"][0]["estimated_amount"] is None for d in plan["days"] for a in d["activities"]
    )
    assert any(
        "https://en.wikipedia.org/?curid=" in a["notes"] for a in plan["days"][0]["activities"]
    )
    assert all(not d["activities"] for d in plan["days"][1:])
    assert inputs.model_dump() == before


@pytest.mark.parametrize(
    "variant",
    [
        "must_conflict",
        "clarify",
        "source_down",
        "route_down",
        "bad_snap",
        "invented_schedule",
        "no_credit",
        "bad_key",
    ],
)
def test_failures_do_not_return_partial_or_fabricated_plans(inputs, variant):
    before = inputs.model_dump()
    p = Provider(variant)
    with pytest.raises((ProviderError, PlanningError, ValueError)) as error:
        run(inputs, p)
    assert "test-only-private-key" not in str(error.value)
    if variant in ["must_conflict", "clarify", "source_down", "route_down", "bad_snap"]:
        assert "itinerary_schedule" not in p.events
    assert inputs.model_dump() == before


def test_an_invented_place_id_is_dropped_and_the_rest_of_the_choice_is_used(inputs):
    plan = run(inputs, Provider("invented"))
    ids = {a["place_id"] for d in plan["days"] for a in d["activities"]}
    assert "unknown-place" not in ids
    titles = [a["title"] for d in plan["days"] for a in d["activities"]]
    assert titles  # the real places the model chose are still planned


def test_thirty_day_trip_keeps_all_dates_and_does_not_restrict_ai_to_seven_days(inputs, provider):
    inputs.details.end_date = inputs.details.start_date.replace(month=5, day=11)
    inputs.details.day_count = 30
    plan = run(inputs, provider)
    assert len(plan["days"]) == 30 and plan["days"][-1]["day_date"] == "2027-05-11"
    assert (
        provider.events.count("itinerary_schedule") == 1
    )  # Completely open later chunks need no paid assembly.


def test_unconfigured_generation_never_calls_a_provider(inputs, monkeypatch, provider):
    monkeypatch.setenv("AI_GENERATION_ENABLED", "0")
    with pytest.raises(ProviderError, match="not configured"):
        run(inputs, provider)
    assert provider.events == []


def fresh_candidates():
    return [
        {
            "id": f"wiki-en-{p['pageid']}",
            "name": p["title"],
            "latitude": p["coordinates"][0]["lat"],
            "longitude": p["coordinates"][0]["lon"],
            "tag": "History",
            "duration": 90,
            "free": False,
            "source": f"https://en.wikipedia.org/?curid={p['pageid']}",
            "checked": datetime.now(timezone.utc).date().isoformat(),
            "openingHours": None,
            "avoidTags": [],
        }
        for p in PAGES
    ]


def test_multilingual_compound_edit_changes_only_the_named_day_and_is_atomic(
    inputs, provider, monkeypatch
):
    # The trip keeps only the model's picks, so the courtyard below is still free to add.
    monkeypatch.setattr("ai_service.generation.top_up", lambda selected, *a, **k: selected)
    plan = run(inputs, provider)
    before = copy.deepcopy(plan)
    monkeypatch.setattr("ai_service.change_requests.candidates", lambda body: fresh_candidates())
    provider.change = {
        "day_number": 1,
        "operations": [
            {
                "action": "remove_stop",
                "activity_id": plan["days"][0]["activities"][0]["activity_id"],
                "value": None,
                "explanation": "Remove the requested first stop.",
            },
            {
                "action": "add_stop",
                "activity_id": None,
                "value": "wiki-en-101",
                "explanation": "Add the requested source-listed courtyard.",
            },
        ],
        "clarification": None,
    }
    body = EditRequest(
        plan=plan, day_number=2, message="في اليوم الأول شيل أول مكان وضيف ساحة الأسود"
    )
    with httpx.Client(transport=httpx.MockTransport(provider)) as c:
        result = propose_changes(body, c)
    assert result["kind"] == "proposal" and result["day_number"] == 1
    assert result["plan"]["days"][1:] == before["days"][1:]
    assert "Court of the Lions" in [a["title"] for a in result["plan"]["days"][0]["activities"]]
    assert "Alhambra" not in [a["title"] for a in result["plan"]["days"][0]["activities"]]
    assert result["plan"]["planning"]["routes"] == "estimated"
    assert plan == before
    provider.change["operations"][1]["value"] = "invented-source-id"
    with httpx.Client(transport=httpx.MockTransport(provider)) as c:
        with pytest.raises(ValueError):
            propose_changes(body, c)
    assert plan == before


def test_missing_edited_day_or_route_failure_keeps_original(inputs, provider, monkeypatch):
    plan = run(inputs, provider)
    before = copy.deepcopy(plan)
    monkeypatch.setattr("ai_service.change_requests.candidates", lambda body: fresh_candidates())
    provider.change = {"day_number": 30, "operations": [], "clarification": None}
    with httpx.Client(transport=httpx.MockTransport(provider)) as c:
        with pytest.raises(ProviderError):
            propose_changes(EditRequest(plan=plan, day_number=1, message="change day"), c)
    assert plan == before


def terminal(manager, job_id):
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        result = manager.read(job_id)
        if result["status"] not in ["queued", "running"]:
            return result
        time.sleep(0.005)
    raise AssertionError("Test job did not finish")


def test_jobs_deduplicate_requests_hide_payloads_and_reject_reused_ids(inputs):
    calls = []

    def worker(req, progress, **kwargs):
        calls.append(req)
        progress("Finding source-listed places")
        progress("Finding source-listed places")
        progress("Checking walking routes")
        return {"plan": {"test": "result"}}

    manager = JobManager(generate_fn=worker)
    try:
        body = JobStart(
            request_key="a" * 64, kind="generate", payload=inputs.model_dump(mode="json")
        )
        first = manager.start(body)
        assert manager.start(body) == first
        result = terminal(manager, first["job_id"])
        assert result["status"] == "succeeded" and len(calls) == 1
        assert set(result) == {"status", "stage", "stages", "result"}
        # Only steps the server actually started, each once, in order.
        assert result["stages"] == [
            "Understanding your request",
            "Finding source-listed places",
            "Checking walking routes",
        ]
        other = body.model_copy(deep=True)
        other.payload["preferences"]["day_style"] = "different"
        with pytest.raises(JobError):
            manager.start(other)
        with pytest.raises(JobError):
            manager.read("b" * 48)
    finally:
        manager.close()


def test_job_cancellation_prevents_following_work_and_returns_no_result(inputs):
    gate = threading.Event()
    started = threading.Event()

    def worker(req, checkpoint, **kwargs):
        started.set()
        gate.wait(1)
        checkpoint()
        raise AssertionError("Cancellation must stop here")

    manager = JobManager(generate_fn=worker)
    try:
        job = manager.start(
            JobStart(request_key="a" * 64, kind="generate", payload=inputs.model_dump(mode="json"))
        )
        assert started.wait(1)
        manager.cancel(job["job_id"])
        gate.set()
        result = terminal(manager, job["job_id"])
        assert result["status"] == "cancelled" and "result" not in result
    finally:
        gate.set()
        manager.close()


def test_private_job_endpoints_require_the_service_token(inputs):
    with TestClient(create_app("private-job-test-token-that-is-more-than-32-characters")) as api:
        assert (
            api.post(
                "/v1/jobs",
                json={
                    "request_key": "a" * 64,
                    "kind": "generate",
                    "payload": inputs.model_dump(mode="json"),
                },
            ).status_code
            == 401
        )
        assert api.get("/v1/jobs/" + "a" * 48).status_code == 401
        assert api.post("/v1/jobs/" + "a" * 48 + "/cancel").status_code == 401


def test_later_start_in_written_style_is_interpreted_then_enforced(inputs):
    inputs.preferences.day_style = "No activities before 11:15 please"
    plan = run(inputs, Provider("late_preference"))
    assert plan["planning"]["preferences"]["start"] == "11:15"
    assert plan["days"][0]["activities"][0]["start_time"] == "11:15"


def test_unknown_admission_for_zero_budget_stops_before_paid_selection(inputs, provider):
    inputs.details.budget_amount = "0.00"
    with pytest.raises(PlanningError, match="free admission"):
        run(inputs, provider)
    assert provider.events == ["source"]


def test_private_http_job_finishes_full_grounded_generation(inputs, provider, monkeypatch):
    import ai_service.app as module

    def worker(req, **kwargs):
        with httpx.Client(transport=httpx.MockTransport(provider)) as client:
            return generate(req, client=client, **kwargs)

    manager = JobManager(generate_fn=worker)
    monkeypatch.setattr(module, "JobManager", lambda: manager)
    token = "private-real-job-check-token-with-more-than-32-characters"
    with TestClient(create_app(token)) as api:
        headers = {"X-Service-Token": token}
        response = api.post(
            "/v1/jobs",
            headers=headers,
            json={
                "request_key": "c" * 64,
                "kind": "generate",
                "payload": inputs.model_dump(mode="json"),
            },
        )
        assert response.status_code == 200
        job_id = response.json()["job_id"]
        terminal(manager, job_id)
        result = api.get("/v1/jobs/" + job_id, headers=headers)
        assert result.status_code == 200 and result.json()["status"] == "succeeded"
        assert result.json()["result"]["plan"]["planning"]["method"] == "ai"


def test_access_or_crowd_limits_the_traveller_never_wrote_are_ignored(inputs):
    # Live Gemini once answered "no shopping malls" with "Busy landmarks".
    plan = run(inputs, Provider("invented_avoid"))
    assert not set(plan["planning"]["preferences"]["avoid"]) & {
        "Busy landmarks",
        "Hills and stairs",
    }


def test_access_or_crowd_limits_the_traveller_wrote_still_need_clarifying(inputs):
    inputs.preferences.exclude = "avoid crowds and steep stairs"
    with pytest.raises(PlanningError, match="step-free access, stairs or crowd"):
        run(inputs, Provider("written_avoid"))


def test_times_too_tight_for_the_checked_walk_are_moved_not_rejected(inputs):
    # Live Gemini once left less time between stops than the checked walk needs.
    plan = run(inputs, Provider("tight"))
    stops = plan["days"][0]["activities"]
    clock = lambda t: int(t[:2]) * 60 + int(t[3:])  # noqa: E731
    first, last = stops[0], stops[-1]
    assert clock(last["start_time"]) >= clock(first["end_time"]) + 15 + 10
    assert [a["title"] for a in stops] == [
        a["title"] for a in run(inputs, Provider())["days"][0]["activities"]
    ]


def test_a_start_before_the_travellers_time_is_moved_to_it(inputs):
    plan = run(inputs, Provider("early"))
    assert plan["days"][0]["activities"][0]["start_time"] == "10:00"


def test_lunch_goes_between_the_morning_and_afternoon_visits(inputs):
    stops = run(inputs, Provider("lunch_last"))["days"][0]["activities"]
    assert len(stops) == 3
    assert stops[1]["place"] is None and stops[0]["place"] and stops[2]["place"]


def test_a_named_food_is_searched_near_the_day_and_can_replace_any_stop(
    inputs, provider, monkeypatch, map_search
):
    import statistics

    import ai_service.change_requests as change_requests

    plan = run(inputs, provider)
    before = copy.deepcopy(plan)
    monkeypatch.setattr("ai_service.change_requests.candidates", lambda body: fresh_candidates())
    day = plan["days"][0]["activities"]
    lat = statistics.fmean(a["place"]["latitude"] for a in day if a.get("place"))
    lon = statistics.fmean(a["place"]["longitude"] for a in day if a.get("place"))
    map_search.answers["pizza"] = [
        {
            "lat": str(lat + 0.001),
            "lon": str(lon + 0.001),
            "osm_type": "node",
            "osm_id": 777,
            "name": "Pizzeria Da Prova",
            "category": "amenity",
            "type": "restaurant",
            "display_name": "Pizzeria Da Prova, Calle Real, Albaicín, Granada",
            "extratags": {"cuisine": "pizza"},
            "namedetails": {},
        }
    ]
    seen = {}
    original = change_requests.structured

    def spy(client, schema, name, instructions, payload, **kw):
        seen["payload"] = payload
        return original(client, schema, name, instructions, payload, **kw)

    monkeypatch.setattr(change_requests, "structured", spy)
    target = next(a for a in day if a.get("place"))
    provider.change = {
        "day_number": 1,
        "operations": [
            {
                "action": "replace_stop",
                "activity_id": target["activity_id"],
                "value": "osm-n777",
                "explanation": "Swap the least essential stop for pizza.",
            }
        ],
        "clarification": None,
    }
    body = EditRequest(
        plan=plan, day_number=1, message="replace any activity by eating pizza in a restaurant"
    )
    with httpx.Client(transport=httpx.MockTransport(provider)) as c:
        result = propose_changes(body, c)
    assert "pizza" in map_search.seen
    assert seen["payload"]["searched_for"] == ["pizza"]
    found = [c for c in seen["payload"]["candidates"] if c.get("searched")]
    assert found == [
        {
            "id": "osm-n777",
            "name": "Pizzeria Da Prova",
            "tag": "Food",
            "searched": True,
            "about": "Restaurant · pizza cuisine · in Calle Real",
        }
    ]
    assert result["kind"] == "proposal"
    new = next(
        a for a in result["plan"]["days"][0]["activities"] if a["title"] == "Pizzeria Da Prova"
    )
    assert new["costs"][0]["category"] == "food" and new["costs"][0]["estimated_amount"] is None
    assert "openstreetmap.org/node/777" in new["notes"]
    assert target["title"] not in [a["title"] for a in result["plan"]["days"][0]["activities"]]
    assert result["plan"]["days"][1:] == before["days"][1:]
    assert plan == before


def test_a_request_naming_nothing_searchable_does_not_search(inputs, provider, map_search):
    from ai_service.edit_search import searched_places

    plan = run(inputs, provider)
    map_search.seen.clear()
    body = EditRequest(plan=plan, day_number=1, message="start day 1 at 10:00")
    assert searched_places(body) == ([], [])
    assert map_search.seen == []


def test_eating_a_named_food_moves_lunch_to_a_matching_place_and_keeps_the_sights(
    inputs, provider, map_search
):
    from ai_service.edit_search import meal_swap

    plan = run(inputs, provider)
    acts = plan["days"][0]["activities"]
    lunch = next((a for a in acts if a["place"] is None and "lunch" in a["title"].lower()), None)
    if lunch is None:
        pytest.skip("this fixture plan has no lunch break")
    before = copy.deepcopy(plan)
    near = next(a["place"] for a in reversed(acts[: acts.index(lunch)]) if a.get("place"))
    map_search.answers["pizza"] = [
        {
            "lat": str(near["latitude"] + 0.002),
            "lon": str(near["longitude"]),
            "osm_type": "node",
            "osm_id": 778,
            "name": "Forno Prova",
            "category": "amenity",
            "type": "restaurant",
            "display_name": "Forno Prova, Via Uno, Centro, City",
            "extratags": {"cuisine": "pizza"},
            "namedetails": {},
        }
    ]
    result = meal_swap(EditRequest(plan=plan, day_number=1, message="I want to eat pizza"))
    assert result["kind"] == "proposal"
    new = result["plan"]["days"][0]["activities"]
    assert [a["title"] for a in new if a.get("place")] == [
        a["title"] for a in acts if a.get("place")
    ]
    changed = next(a for a in new if a["activity_id"] == lunch["activity_id"])
    assert changed["title"].endswith("lunch at Forno Prova") or changed["title"] == (
        "Lunch at Forno Prova"
    )
    assert "openstreetmap.org/node/778" in changed["notes"]
    assert (changed["start_time"], changed["end_time"]) == (lunch["start_time"], lunch["end_time"])
    assert result["plan"]["days"][1:] == before["days"][1:] and plan == before
    # Naming a stop, or asking for dinner, leaves the decision to the editor.
    stop = next(a for a in acts if a.get("place"))
    assert (
        meal_swap(
            EditRequest(plan=plan, day_number=1, message=f"replace {stop['title']} with pizza")
        )
        is None
    )
    assert meal_swap(EditRequest(plan=plan, day_number=1, message="pizza for dinner")) is None


def test_a_cheaper_day_swaps_paid_sights_for_free_places_nearby(inputs, provider, monkeypatch):
    from ai_service import catalog_edits
    from ai_service.edit_search import cheaper_swap

    plan = run(inputs, provider)
    acts = plan["days"][0]["activities"]
    stop = next(a for a in acts if a.get("place") and not a["activity_id"].startswith("break-"))
    for cost in stop["costs"]:
        if cost["category"] == "activity":
            cost["estimated_amount"] = "16.00"
    before = copy.deepcopy(plan)
    garden = {
        "id": "osm-garden-1",
        "name": "Quiet Garden",
        "description": "Public garden",
        "tag": "Nature",
        "free": True,
        "avoidTags": [],
        "latitude": stop["place"]["latitude"] + 0.001,
        "longitude": stop["place"]["longitude"],
        "duration": 60,
        "source": "https://www.openstreetmap.org/way/1",
        "checked": "2026-12-17",
    }
    monkeypatch.setattr(catalog_edits, "candidates", lambda body: [garden])
    request = EditRequest(plan=plan, day_number=1, message="Make day 1 cheaper with free places")
    result = cheaper_swap(request)
    assert result["kind"] == "proposal", result
    titles = [a["title"] for a in result["plan"]["days"][0]["activities"]]
    assert "Quiet Garden" in titles and stop["title"] not in titles
    assert f"{stop['title']} → Quiet Garden" in result["message"]
    assert "16 less" in result["message"]
    # Everything else keeps its time; the free place starts in the old stop's slot.
    kept = {a["activity_id"]: (a["start_time"], a["end_time"]) for a in acts}
    for a in result["plan"]["days"][0]["activities"]:
        if a["activity_id"] in kept:
            assert (a["start_time"], a["end_time"]) == kept[a["activity_id"]]
        else:
            assert a["start_time"] == stop["start_time"] and a["end_time"] <= stop["end_time"]
    assert result["plan"]["days"][1:] == before["days"][1:] and plan == before
    # Nothing free nearby: say so instead of guessing.
    monkeypatch.setattr(catalog_edits, "candidates", lambda body: [])
    assert cheaper_swap(request)["kind"] == "clarification"
    # Setting a budget is a different request.
    assert (
        cheaper_swap(EditRequest(plan=plan, day_number=1, message="set the budget to 90")) is None
    )
    assert (
        cheaper_swap(EditRequest(plan=plan, day_number=1, message="start day 1 at 10:00")) is None
    )


def test_a_walk_over_the_limit_splits_the_day_instead_of_failing():
    # New York: two places 2 km apart as the crow flies can be an hour's walk apart.
    from datetime import date

    from ai_service.generation import trim_long_walks
    from ai_service.live_contract import Assignment, RouteLeg

    now = datetime.now(timezone.utc)

    def leg(a, b, minutes):
        return RouteLeg(
            origin_id=a,
            destination_id=b,
            minutes=minutes,
            mode="WALK",
            provider="osrm_foot",
            checked_at=now,
        )

    day = Assignment(day_date=date(2027, 4, 12), area="Midtown", place_ids=["a", "b", "c"])
    legs = [leg("a", "b", 12), leg("b", "c", 70)]
    days, kept = trim_long_walks([day], legs, "walk")
    assert days[0].place_ids == ["a", "b"] and [(x.origin_id, x.destination_id) for x in kept] == [
        ("a", "b")
    ]
    # A must-see place decides which side is kept.
    days, kept = trim_long_walks([day], legs, "walk", ["c"])
    assert days[0].place_ids == ["c"] and kept == []
    # Short-walk travellers have a 20-minute limit.
    days, _ = trim_long_walks([day], [leg("a", "b", 25), leg("b", "c", 5)], "short")
    assert days[0].place_ids == ["b", "c"]


def test_a_cuisine_for_dinner_moves_that_days_dinner_and_keeps_the_rest(
    inputs, provider, map_search
):
    from ai_service.day_frame import around_edit
    from ai_service.edit_search import framed_meal_swap

    plan = run(inputs, provider)
    acts = plan["days"][0]["activities"]
    last = next(a["place"] for a in reversed(acts) if a.get("place"))
    dinner = {
        "activity_id": "frame-dinner-0123456789ab",
        "place_id": None,
        "sequence_no": len(acts) + 1,
        "title": "Dinner at Old Tavern",
        "start_time": "19:00",
        "end_time": "20:30",
        "travel_minutes_before": 8,
        "origin": "user",
        "place": None,
        "notes": "About 8 min walk.",
        "costs": [
            {
                "category": "food",
                "estimated_amount": "32.00",
                "estimate_source": "Estimate: dinner per person, not a quote",
            }
        ],
    }
    acts.append(dinner)
    before = copy.deepcopy(plan)
    map_search.answers["sushi"] = [
        {
            "lat": str(last["latitude"] + 0.002),
            "lon": str(last["longitude"]),
            "osm_type": "node",
            "osm_id": 991,
            "name": "Sushi Prova",
            "category": "amenity",
            "type": "restaurant",
            "display_name": "Sushi Prova, Via Due, Centro, City",
            "extratags": {"cuisine": "sushi"},
            "namedetails": {},
        }
    ]
    body = EditRequest(plan=plan, day_number=1, message="Add a sushi place for dinner on day 1")
    result = framed_meal_swap(body)
    assert (
        result["kind"] == "proposal" and "Dinner on day 1 moves to Sushi Prova" in result["message"]
    )
    new = result["plan"]["days"][0]["activities"]
    changed = next(a for a in new if a["activity_id"] == dinner["activity_id"])
    assert changed["title"] == "Dinner at Sushi Prova"
    assert "openstreetmap.org/node/991" in changed["notes"]
    assert (changed["start_time"], changed["end_time"]) == ("19:00", "20:30")
    assert [a["title"] for a in new if a.get("place")] == [
        a["title"] for a in acts if a.get("place")
    ]
    assert result["plan"]["days"][1:] == before["days"][1:] and plan == before
    # The edit wrapper uses it before stripping the meals.
    wrapped = around_edit(lambda *a, **k: pytest.fail("the editor should not run"))(body)
    assert (
        wrapped["mode"] in ("ai", "guided")
        and wrapped["plan"]["days"][0]["activities"][-1]["title"] == "Dinner at Sushi Prova"
    )
    # Without a dinner entry, a cuisine alone, or a locked dinner, it leaves it to the editor.
    assert (
        framed_meal_swap(EditRequest(plan=plan, day_number=1, message="sushi for breakfast"))
        is None
    )
    assert framed_meal_swap(EditRequest(plan=plan, day_number=1, message="dinner at 20:00")) is None


def test_a_restaurant_listed_as_closed_at_lunchtime_is_passed_over(inputs, provider, map_search):
    from ai_service.edit_search import meal_swap

    plan = run(inputs, provider)
    acts = plan["days"][0]["activities"]
    lunch = next((a for a in acts if a["place"] is None and "lunch" in a["title"].lower()), None)
    if lunch is None:
        pytest.skip("this fixture plan has no lunch break")
    near = next(a["place"] for a in reversed(acts[: acts.index(lunch)]) if a.get("place"))

    def place(osm_id, name, km, hours):
        return {
            "lat": str(near["latitude"] + km / 111),
            "lon": str(near["longitude"]),
            "osm_type": "node",
            "osm_id": osm_id,
            "name": name,
            "category": "amenity",
            "type": "restaurant",
            "display_name": f"{name}, Via Uno, Centro, City",
            "extratags": {"cuisine": "pizza", "opening_hours": hours},
            "namedetails": {},
        }

    map_search.answers["pizza"] = [
        place(801, "Evening Pizza", 0.1, "Mo-Su 18:00-23:00"),
        place(802, "Daytime Pizza", 0.3, "Mo-Su 11:00-23:00"),
    ]
    result = meal_swap(EditRequest(plan=plan, day_number=1, message="I want to eat pizza"))
    changed = next(
        a
        for a in result["plan"]["days"][0]["activities"]
        if a["activity_id"] == lunch["activity_id"]
    )
    assert "Daytime Pizza" in changed["title"]


def test_too_few_chosen_places_are_topped_up_from_the_same_sources(inputs):
    from ai_service.generation import top_up

    def place(n, tag="History", name=None):
        return {
            "id": f"p{n}",
            "name": name or f"Place {n}",
            "tag": tag,
            "avoidTags": [],
            "free": True,
            # One compact old town: every place within a few hundred metres.
            "latitude": 41.89 + n * 0.0005,
            "longitude": 12.48,
        }

    request = inputs.model_copy(deep=True)
    request.preferences.exclude = "zoo"
    sources = [
        place(1),
        place(2, tag="Food"),  # lunch and dinner cover food
        place(3, name="City Zoo"),  # the traveller wrote "zoo"
        place(4),
        place(5),
        place(6),
        place(7),
        place(8),
        place(9),
    ]
    chosen = top_up([sources[0]], sources, request, excluded_ids=["p4"])
    # Three days: about two stops a day, in the sources' own order.
    assert [p["id"] for p in chosen] == ["p1", "p5", "p6", "p7", "p8", "p9"]
    plenty = [place(n) for n in range(10, 17)]
    assert top_up(plenty, sources, request) == plenty  # enough already: nothing added


def test_an_outlying_area_with_one_chosen_sight_gets_a_listed_neighbour(inputs):
    from ai_service.generation import top_up

    def place(n, lat, lon):
        return {
            "id": f"p{n}",
            "name": f"Place {n}",
            "tag": "History",
            "avoidTags": [],
            "free": True,
            "latitude": lat,
            "longitude": lon,
        }

    request = inputs.model_copy(deep=True)
    request.details.day_count = 2
    centre = [place(n, 38.711 + n * 0.001, -9.136) for n in range(1, 4)]
    belem = place(10, 38.697, -9.206)  # about 6 km west of the centre
    tower = place(11, 38.692, -9.216)  # next to it, not chosen by the model
    far = place(12, 38.60, -9.40)  # too far from either
    chosen = top_up([*centre, belem], [*centre, belem, far, tower], request)
    assert [p["id"] for p in chosen] == ["p1", "p2", "p3", "p10", "p11"]


def test_a_chat_follow_up_is_read_with_the_earlier_messages_and_every_needed_change_is_made(
    inputs, provider, monkeypatch
):
    from ai_service.edits import ChatTurn

    plan = run(inputs, provider)
    monkeypatch.setattr("ai_service.change_requests.candidates", lambda body: fresh_candidates())
    stops = plan["days"][0]["activities"]
    provider.change = {
        "day_number": 1,
        "operations": [
            {
                "action": "remove_stop",
                "activity_id": a["activity_id"],
                "value": None,
                "explanation": "Keep the day free.",
            }
            for a in stops
            if not a["activity_id"].startswith("break-")
        ],
        "clarification": None,
    }
    assert len(provider.change["operations"]) > 1
    history = [
        ChatTurn(role="you", text="I want to stay at the hotel all day and drink tea."),
        ChatTurn(role="planner", text="Would you like a teahouse near the water?"),
    ]
    body = EditRequest(
        plan=plan, day_number=1, message="I will just bring my tea with me", history=history
    )
    with httpx.Client(transport=httpx.MockTransport(provider)) as c:
        result = propose_changes(body, c)
    # The AI saw the earlier turns, oldest first.
    assert [t["text"] for t in provider.change_payload["earlier_messages"]] == [
        t.text for t in history
    ]
    left = result["plan"]["days"][0]["activities"]
    assert result["kind"] == "proposal"
    assert all(a["activity_id"].startswith("break-") for a in left)
    # The reply names what the proposal really removes.
    assert result["message"].startswith("This change to day 1 removes")
    for a in stops:
        if not a["activity_id"].startswith("break-"):
            assert a["title"] in result["message"]


def test_a_question_never_claims_that_something_was_changed():
    from ai_service.change_requests import honest_question

    asked = honest_question(
        "I have cleared your itinerary for day 2 so you can stay at the hotel. "
        "Would you like me to find a teahouse near the waterfront instead?"
    )
    assert "cleared" not in asked
    assert asked.startswith("Nothing was changed yet.")
    assert asked.endswith("instead?")
    plain = "Which stop should I replace?"
    assert honest_question(plain) == plain
