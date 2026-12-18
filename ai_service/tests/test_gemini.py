import json

import httpx
import pytest
from pydantic import Field

from ai_service.ai import configured, settings, structured
from ai_service.change_requests import propose_changes
from ai_service.edits import EditRequest, ai_edit_ready
from ai_service.gemini import output_schema
from ai_service.generation import generate
from ai_service.models import StrictModel
from ai_service.providers import ProviderError
from ai_service.tests.test_generation import Provider, fresh_candidates
from ai_service.tests.test_generation import inputs as inputs


class Result(StrictModel):
    answer: str = Field(max_length=10)


@pytest.fixture
def free(monkeypatch):
    for key, value in {
        "AI_PROVIDER": "gemini",
        "AI_FREE_ONLY": "1",
        "GEMINI_API_KEY": "test-only-gemini-key",
        "AI_MODEL": "gemini-3.1-flash-lite",
        "AI_EDIT_MODEL": "gemini-3.1-flash-lite",
        "GEMINI_FREE_PROJECT_CONFIRMED": "1",
        "AI_GENERATION_ENABLED": "1",
        "AI_EDITS_ENABLED": "1",
    }.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr("ai_service.gemini.pace", lambda checkpoint: checkpoint())


def native(text='{"answer":"yes"}', **changes):
    result = {
        "candidates": [
            {"finishReason": "STOP", "content": {"role": "model", "parts": [{"text": text}]}}
        ]
    }
    result.update(changes)
    return result


def test_native_request_has_no_paid_tools_or_secret_in_url_and_validates_output(free):
    calls = []

    def handler(req):
        calls.append(req)
        assert (
            req.url.host == "generativelanguage.googleapis.com"
            and req.url.path == "/v1beta/models/gemini-3.1-flash-lite:generateContent"
        )
        assert not req.url.query and req.headers["x-goog-api-key"] == "test-only-gemini-key"
        assert "authorization" not in req.headers
        data = json.loads(req.content)
        assert data["store"] is False and "tools" not in data and "cachedContent" not in data
        assert data["generationConfig"]["responseMimeType"] == "application/json"
        assert data["generationConfig"]["maxOutputTokens"] == 1000
        assert data["generationConfig"]["candidateCount"] == 1
        assert data["generationConfig"]["responseJsonSchema"]["additionalProperties"] is False
        assert (
            "maxLength"
            not in data["generationConfig"]["responseJsonSchema"]["properties"]["answer"]
        )
        return httpx.Response(200, json=native())

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        result = structured(
            client,
            Result,
            "test",
            "Use the schema.",
            {"message": "Quiet local history"},
            tokens=1000,
        )
    assert result.answer == "yes" and len(calls) == 1
    assert configured("AI_GENERATION_ENABLED") and ai_edit_ready()


@pytest.mark.parametrize(
    "override",
    [
        {"AI_PROVIDER": "openai"},
        {"AI_MODEL": "gemini-4-hydrogen"},
        {"GEMINI_FREE_PROJECT_CONFIRMED": "0"},
        {"GEMINI_API_KEY": ""},
        {"AI_PROVIDER": "unknown"},
    ],
)
def test_free_only_blocks_unapproved_providers_models_and_unconfirmed_projects(
    free, monkeypatch, override
):
    monkeypatch.setenv("OPENAI_API_KEY", "test-accidentally-present-paid-key")
    for key, value in override.items():
        monkeypatch.setenv(key, value)
    calls = []
    with httpx.Client(transport=httpx.MockTransport(lambda req: calls.append(req))) as client:
        with pytest.raises(ProviderError):
            structured(client, Result, "test", "Use schema.", {})
    assert calls == [] and not configured("AI_GENERATION_ENABLED")


def test_no_free_policy_setting_defaults_to_free_only(free, monkeypatch):
    monkeypatch.delenv("AI_FREE_ONLY")
    monkeypatch.setenv("AI_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "test-only-paid-key")
    with pytest.raises(ProviderError, match="Paid AI is disabled"):
        settings()


@pytest.mark.parametrize("status", [302, 400, 401, 402, 403, 404, 429, 500, 503])
def test_provider_failures_never_retry_upgrade_or_leak_keys(free, status):
    calls = []

    def handler(req):
        calls.append(req)
        return httpx.Response(status, json={"error": {"message": "test-only-gemini-key"}})

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ProviderError) as error:
            structured(client, Result, "test", "Use schema.", {})
    assert len(calls) == 1 and "test-only-gemini-key" not in str(error.value)
    if status == 429:
        assert "free quota" in str(error.value)
    if status == 402:
        assert "Free-tier" in str(error.value)


def test_free_device_verification_error_never_tells_user_to_pay(free):
    def handler(req):
        return httpx.Response(
            403,
            json={
                "error": {
                    "status": "FREE_TIER_VERIFICATION_REQUIRED",
                    "message": "Verify or set up billing with test-only-gemini-key",
                }
            },
        )

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ProviderError, match="free project/device verification") as error:
            structured(client, Result, "test", "Use schema.", {})
    assert "Keep billing disabled" in str(error.value) and "test-only-gemini-key" not in str(
        error.value
    )


@pytest.mark.parametrize(
    "case",
    [
        "incomplete",
        "blocked",
        "empty",
        "malformed",
        "extra_fields",
        "oversize_field",
        "function",
        "multiple",
    ],
)
def test_invalid_or_blocked_model_responses_are_rejected(free, case):
    raw = native()
    if case == "incomplete":
        raw["candidates"][0]["finishReason"] = "MAX_TOKENS"
    if case == "blocked":
        raw["promptFeedback"] = {"blockReason": "SAFETY"}
    if case == "empty":
        raw["candidates"] = []
    if case == "malformed":
        raw = native("not JSON")
    if case == "extra_fields":
        raw = native('{"answer":"yes","new_field":true}')
    if case == "oversize_field":
        raw = native(json.dumps({"answer": "x" * 11}))
    if case == "function":
        raw["candidates"][0]["content"]["parts"] = [{"functionCall": {"name": "pay"}}]
    if case == "multiple":
        raw["candidates"] *= 2
    with httpx.Client(
        transport=httpx.MockTransport(lambda req: httpx.Response(200, json=raw))
    ) as client:
        with pytest.raises(ProviderError):
            structured(client, Result, "test", "Use schema.", {})


@pytest.mark.parametrize(
    "text",
    [
        "Contact me at example@example.test",
        "Phone +961 3 123456",
        "Passport number: FAKE-123",
        "password: example-only",
    ],
)
def test_obvious_personal_identifiers_stop_before_free_provider_request(free, text):
    calls = []
    with httpx.Client(transport=httpx.MockTransport(lambda req: calls.append(req))) as client:
        with pytest.raises(ProviderError, match="personal"):
            structured(client, Result, "test", "Use schema.", {"request": text})
    assert calls == []


def test_schema_normalization_preserves_field_names_and_required_fields():
    class Names(StrictModel):
        pattern: str = Field(max_length=5)
        maximum: int = Field(le=2)

    schema = output_schema(Names)
    assert set(schema["properties"]) == {"pattern", "maximum"}
    assert set(schema["required"]) == {"pattern", "maximum"}


class GeminiProvider(Provider):
    def __call__(self, req):
        if req.url.host != "generativelanguage.googleapis.com":
            return super().__call__(req)
        data = json.loads(req.content)
        props = data["generationConfig"]["responseJsonSchema"]["properties"]
        name = (
            "travel_preferences"
            if "choices" in props
            else "itinerary_changes"
            if "operations" in props
            else "itinerary_schedule"
        )
        # Reuse semantic fixture responses, never a network connection to OpenAI.
        old = httpx.Request(
            "POST",
            "https://api.openai.com/v1/responses",
            headers={"Authorization": "Bearer test-only-private-key"},
            json={
                "store": False,
                "text": {"format": {"name": name, "strict": True}},
                "input": [
                    {"role": "system", "content": data["systemInstruction"]["parts"][0]["text"]},
                    {"role": "user", "content": data["contents"][0]["parts"][0]["text"]},
                ],
            },
        )
        response = super().__call__(old)
        assert response.status_code == 200
        return httpx.Response(200, json=native(response.json()["output"][0]["content"][0]["text"]))


def test_gemini_runs_grounded_generation_and_multilingual_compound_edits(inputs, free, monkeypatch):
    # The trip keeps only the model's picks, so the place added below is still free to add.
    monkeypatch.setattr("ai_service.generation.top_up", lambda selected, *a, **k: selected)
    provider = GeminiProvider()
    with httpx.Client(transport=httpx.MockTransport(provider)) as client:
        plan = generate(inputs, client=client)["plan"]
    assert plan["planning"]["method"] == "ai" and plan["planning"]["routes"] == "checked"
    assert provider.events == ["source", "travel_preferences", "route", "itinerary_schedule"]
    monkeypatch.setattr("ai_service.change_requests.candidates", lambda body: fresh_candidates())
    provider.change = {
        "day_number": 1,
        "operations": [
            {
                "action": "remove_stop",
                "activity_id": plan["days"][0]["activities"][0]["activity_id"],
                "value": None,
                "explanation": "Remove requested stop.",
            },
            {
                "action": "add_stop",
                "activity_id": None,
                "value": "wiki-en-101",
                "explanation": "Add the requested source-listed place.",
            },
        ],
        "clarification": None,
    }
    with httpx.Client(transport=httpx.MockTransport(provider)) as client:
        reply = propose_changes(
            EditRequest(
                plan=plan, day_number=2, message="في اليوم الأول بدّل أول مكان بساحة الأسود"
            ),
            client,
        )
    assert reply["kind"] == "proposal" and reply["day_number"] == 1
    assert reply["plan"]["days"][1:] == plan["days"][1:]
    assert any(a["title"] == "Court of the Lions" for a in reply["plan"]["days"][0]["activities"])
