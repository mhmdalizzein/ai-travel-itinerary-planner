import copy
import json
from datetime import date, datetime, timedelta, timezone

import httpx
import pytest
from pydantic import ValidationError

from ai_service.live_contract import (
    Evidence,
    ProposedSchedule,
    ScheduleError,
    Venue,
    Window,
    validate_schedule,
)
from ai_service.models import PlanningRequest
from ai_service.providers import GoogleTravel, OpenAIPlanner, ProviderError, regular_windows

NOW = datetime.now(timezone.utc)
DAY = date(2027, 4, 12)
KEY = "test-only-provider-key"


@pytest.fixture
def inputs():
    request = PlanningRequest.model_validate(
        {
            "details": {
                "destination": {
                    "destination_id": 6,
                    "city_name": "Rome",
                    "country_code": "IT",
                    "timezone_name": "Europe/Rome",
                },
                "start_date": str(DAY),
                "end_date": str(DAY),
                "day_count": 1,
                "budget_amount": "200.00",
                "currency_code": "EUR",
                "interests": [{"interest_id": 1, "name": "History"}],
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
    places = [
        Venue(
            id=key,
            name=name,
            latitude=lat,
            longitude=12.49,
            tag="History",
            avoid_tags=[],
            unverified_constraints=[],
            visit_minutes=60,
            opening_windows={DAY: [{"start": 540, "end": 1080}]},
            hours_basis="regular",
            source_url="https://www.google.com/maps",
            retrieved_at=NOW,
            attributions=[],
        )
        for key, name, lat in [("google:a", "Venue A", 41.89), ("google:b", "Venue B", 41.892)]
    ]
    evidence = Evidence(
        venues=places,
        days=[{"day_date": DAY, "area": "Central district", "place_ids": [p.id for p in places]}],
        legs=[
            {
                "origin_id": "google:a",
                "destination_id": "google:b",
                "minutes": 10,
                "mode": "WALK",
                "provider": "google_routes",
                "checked_at": NOW,
            }
        ],
    )
    proposal = ProposedSchedule.model_validate(
        {
            "days": [
                {
                    "day_date": str(DAY),
                    "summary": "A compact history day.",
                    "stops": [
                        {
                            "kind": "main",
                            "place_id": "google:a",
                            "start": "09:30",
                            "explanation": "Matches your history interest.",
                        },
                        {
                            "kind": "break",
                            "place_id": None,
                            "start": "10:45",
                            "explanation": "Time to eat or rest nearby.",
                        },
                        {
                            "kind": "main",
                            "place_id": "google:b",
                            "start": "12:10",
                            "explanation": "Keeps the route compact.",
                        },
                    ],
                }
            ]
        }
    )
    return request, evidence, proposal


def test_valid_evidence_backed_schedule_is_accepted_without_mutating_inputs(inputs):
    request, evidence, proposal = inputs
    before = evidence.model_dump()
    assert validate_schedule(request, evidence, proposal, NOW) is proposal
    assert evidence.model_dump() == before


@pytest.mark.parametrize(
    "change",
    [
        lambda r, e, p: p.days[0].stops[0].__setattr__("place_id", "invented"),
        lambda r, e, p: p.days[0].stops[0].__setattr__("start", "08:00"),
        lambda r, e, p: p.days[0].stops[1].__setattr__("start", "10:00"),
        lambda r, e, p: p.days[0].stops[2].__setattr__("start", "11:50"),
        lambda r, e, p: p.days[0].stops[2].__setattr__("start", "18:00"),
        lambda r, e, p: p.days[0].stops.pop(1),
        lambda r, e, p: e.legs.clear(),
        lambda r, e, p: e.legs[0].__setattr__("origin_id", "google:b"),
        lambda r, e, p: e.legs[0].__setattr__("minutes", 60),
        lambda r, e, p: e.venues[1].__setattr__("latitude", 42.5),
        lambda r, e, p: e.venues[0].opening_windows.__setitem__(DAY, []),
        lambda r, e, p: e.venues[0].opening_windows.__setitem__(DAY, [Window(start=600, end=620)]),
        lambda r, e, p: e.venues[0].__setattr__("retrieved_at", NOW - timedelta(days=2)),
        lambda r, e, p: e.legs[0].__setattr__("checked_at", NOW + timedelta(hours=1)),
        lambda r, e, p: r.preferences.__setattr__("exclude", "Venue A"),
        lambda r, e, p: r.details.__setattr__("budget_amount", "0.00"),
        lambda r, e, p: e.days[0].place_ids.append("google:a"),
        lambda r, e, p: p.days[0].__setattr__("day_date", DAY + timedelta(days=1)),
    ],
)
def test_business_rules_reject_bad_model_output_or_source_context(inputs, change):
    request, evidence, proposal = inputs
    # Revalidate changed evidence to retain its nested typed models.
    change(request, evidence, proposal)
    with pytest.raises((ScheduleError, ValidationError)):
        validate_schedule(request, Evidence.model_validate(evidence.model_dump()), proposal, NOW)


def test_unknown_exclusion_coverage_blocks_generation(inputs):
    request, evidence, proposal = inputs
    request.preferences.avoid = ["Hills and stairs"]
    evidence.venues[0].unverified_constraints = ["Hills and stairs"]
    with pytest.raises(ScheduleError, match="additional source verification"):
        validate_schedule(request, evidence, proposal, NOW)


def test_structural_schema_rejects_fabricated_break_venue_and_prices(inputs):
    _, _, proposal = inputs
    data = proposal.model_dump(mode="json")
    data["days"][0]["stops"][1]["place_id"] = "invented cafe"
    with pytest.raises(ValidationError):
        ProposedSchedule.model_validate(data)
    data = proposal.model_dump(mode="json")
    data["total_price"] = "12.00"
    with pytest.raises(ValidationError):
        ProposedSchedule.model_validate(data)


def test_regular_hours_handle_overnight_week_wrap_and_24_hour_opening():
    saturday = date(2027, 4, 17)
    sunday = saturday + timedelta(days=1)
    hours = {"periods": [{"open": {"day": 6, "hour": 22}, "close": {"day": 0, "hour": 2}}]}
    values = regular_windows(hours, [saturday, sunday])
    assert [(w.start, w.end) for w in values[saturday]] == [(1320, 1440)]
    assert [(w.start, w.end) for w in values[sunday]] == [(0, 120)]
    always = regular_windows({"periods": [{"open": {"day": 0, "hour": 0}}]}, [DAY])
    assert always[DAY][0].end == 1440
    assert regular_windows(None, [DAY]) == {}
    assert regular_windows({"periods": [{"open": {"day": "bad"}}]}, [DAY]) == {}


def google_record():
    return {
        "id": "abc",
        "displayName": {"text": "A museum"},
        "location": {"latitude": 41.89, "longitude": 12.49},
        "types": ["museum"],
        "businessStatus": "OPERATIONAL",
        "addressComponents": [{"types": ["country"], "shortText": "IT"}],
        "regularOpeningHours": {
            "periods": [{"open": {"day": 1, "hour": 9}, "close": {"day": 1, "hour": 18}}]
        },
        "attributions": [{"provider": "Test source", "providerUri": "https://example.test"}],
    }


def test_google_search_filters_closed_wrong_country_and_invalid_records(inputs):
    request, _, _ = inputs
    record = google_record()
    closed = copy.deepcopy(record)
    closed["id"] = "closed"
    closed["businessStatus"] = "CLOSED_PERMANENTLY"
    foreign = copy.deepcopy(record)
    foreign["addressComponents"][0]["shortText"] = "FR"
    invalid = copy.deepcopy(record)
    invalid["location"]["latitude"] = 200
    malformed = copy.deepcopy(record)
    malformed["addressComponents"] = ["broken"]

    def handler(http):
        assert str(http.url) == "https://places.googleapis.com/v1/places:searchText"
        assert KEY not in str(http.url) and KEY not in http.content.decode()
        assert http.headers["X-Goog-Api-Key"] == KEY
        assert "regularOpeningHours" in http.headers["X-Goog-FieldMask"]
        assert json.loads(http.content)["pageSize"] == 20
        return httpx.Response(
            200, json={"places": [record, record, closed, foreign, invalid, malformed]}
        )

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        found = GoogleTravel(client, KEY).search(request, "attractions")
    assert len(found) == 1 and found[0].id == "google:abc"
    assert found[0].avoid_tags == ["Museums"] and found[0].hours_basis == "regular"
    assert found[0].known_free is False


@pytest.mark.parametrize("duration,expected", [("0s", 0), ("61s", 2), ("120.5s", 3)])
def test_google_walking_route_duration_is_rounded_up(inputs, duration, expected):
    _, evidence, _ = inputs

    def handler(http):
        assert json.loads(http.content)["travelMode"] == "WALK"
        return httpx.Response(200, json={"routes": [{"duration": duration, "distanceMeters": 100}]})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        leg = GoogleTravel(client, KEY).walking_leg(*evidence.venues)
    assert leg.minutes == expected and leg.origin_id == "google:a" and leg.mode == "WALK"


@pytest.mark.parametrize("duration", ["NaNs", "-1s", "7201s", "unknown", None])
def test_invalid_routing_times_never_become_verified(inputs, duration):
    _, evidence, _ = inputs
    with httpx.Client(
        transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json={"routes": [{"duration": duration}]})
        )
    ) as client:
        with pytest.raises(ProviderError):
            GoogleTravel(client, KEY).walking_leg(*evidence.venues)


def response_for(proposal):
    return {
        "status": "completed",
        "output": [
            {
                "type": "message",
                "content": [{"type": "output_text", "text": proposal.model_dump_json()}],
            }
        ],
    }


def test_openai_uses_strict_schema_and_validates_output(inputs):
    request, evidence, proposal = inputs

    def handler(http):
        assert str(http.url) == "https://api.openai.com/v1/responses"
        body = json.loads(http.content)
        assert body["store"] is False and body["max_output_tokens"] == 5000
        assert body["model"] == "model-under-test" and body["text"]["format"]["strict"] is True
        assert "google:a" in body["input"][1]["content"]
        assert KEY not in http.content.decode() and http.headers["Authorization"] == f"Bearer {KEY}"
        return httpx.Response(200, json=response_for(proposal))

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        result = OpenAIPlanner(client, KEY, "model-under-test").assemble(request, evidence, NOW)
    assert result == proposal


@pytest.mark.parametrize(
    "case", ["invented", "incomplete", "refusal", "malformed", "rate_limit", "timeout", "redirect"]
)
def test_ai_failures_are_sanitized_and_preserve_existing_data(inputs, case):
    request, evidence, proposal = inputs
    before = proposal.model_dump()
    calls = []

    def handler(http):
        calls.append(http)
        if case == "timeout":
            raise httpx.ReadTimeout("private transport detail", request=http)
        if case == "rate_limit":
            return httpx.Response(429, json={"error": {"message": KEY}})
        if case == "redirect":
            return httpx.Response(302, headers={"location": "https://untrusted.example/steal"})
        if case == "incomplete":
            return httpx.Response(200, json={"status": "incomplete", "output": []})
        if case == "refusal":
            return httpx.Response(
                200,
                json={
                    "status": "completed",
                    "output": [{"content": [{"type": "refusal", "refusal": "cannot do that"}]}],
                },
            )
        if case == "malformed":
            return httpx.Response(200, json={"status": "completed", "output": "broken"})
        invalid = proposal.model_copy(deep=True)
        invalid.days[0].stops[0].place_id = "invented"
        return httpx.Response(200, json=response_for(invalid))

    with httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True) as client:
        with pytest.raises(ProviderError) as caught:
            OpenAIPlanner(client, KEY, "model-under-test").assemble(request, evidence, NOW)
    assert KEY not in str(caught.value) and len(calls) == 1
    assert proposal.model_dump() == before


def test_invalid_evidence_prevents_any_billable_model_call(inputs):
    request, evidence, _ = inputs
    evidence.legs = []
    calls = []
    with httpx.Client(transport=httpx.MockTransport(lambda http: calls.append(http))) as client:
        with pytest.raises(ScheduleError):
            OpenAIPlanner(client, KEY, "model-under-test").assemble(request, evidence, NOW)
    assert calls == []


@pytest.mark.parametrize(
    "point",
    [
        {"day": 7},
        {"day": -1},
        {"day": True},
        {"day": 1, "hour": 24},
        {"day": 1, "minute": 60},
        {"day": 1, "hour": -1},
        {"day": "1"},
        [],
    ],
)
def test_malformed_opening_hours_stay_unknown(point):
    hours = {"periods": [{"open": point, "close": {"day": 1, "hour": 18}}]}
    assert regular_windows(hours, [DAY]) == {}


@pytest.mark.parametrize("operation", ["search", "route"])
def test_google_redirects_cannot_forward_credentials(inputs, operation):
    request, evidence, _ = inputs
    calls = []

    def redirect(http):
        calls.append(http)
        return httpx.Response(302, headers={"location": "https://untrusted.example/steal"})

    with httpx.Client(transport=httpx.MockTransport(redirect), follow_redirects=True) as client:
        provider = GoogleTravel(client, KEY)
        with pytest.raises(ProviderError):
            if operation == "search":
                provider.search(request, "attractions")
            else:
                provider.walking_leg(*evidence.venues)
    assert len(calls) == 1


@pytest.mark.parametrize(
    "key,model", [("", "model"), (" ", "model"), (KEY, ""), (KEY, " "), (KEY, "x\nmodel")]
)
def test_missing_or_invalid_ai_configuration_never_sends_a_request(key, model):
    calls = []
    with httpx.Client(transport=httpx.MockTransport(lambda http: calls.append(http))) as client:
        with pytest.raises(ProviderError):
            OpenAIPlanner(client, key, model)
    assert calls == []


def test_explicitly_confirmed_free_places_allow_a_zero_budget(inputs):
    request, evidence, proposal = inputs
    request.details.budget_amount = "0.00"
    for place in evidence.venues:
        place.known_free = True
    assert validate_schedule(request, evidence, proposal, NOW) == proposal


def test_stale_sources_prevent_any_billable_model_call(inputs):
    request, evidence, _ = inputs
    evidence.venues[0].retrieved_at = NOW - timedelta(days=2)
    calls = []
    with httpx.Client(transport=httpx.MockTransport(lambda http: calls.append(http))) as client:
        with pytest.raises(ScheduleError, match="stale"):
            OpenAIPlanner(client, KEY, "model-under-test").assemble(request, evidence, NOW)
    assert calls == []
