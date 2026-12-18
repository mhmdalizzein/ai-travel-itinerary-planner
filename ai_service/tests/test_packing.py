import copy

from ai_service import packing as packing_module
from ai_service.models import PlanningRequest
from ai_service.packing import AITip, AITips, PackingRequest, packing_list, rule_list
from ai_service.planner import build_catalog_preview
from ai_service.providers import ProviderError
from ai_service.tests.test_planning import payload  # noqa: F401


def trip(payload):  # noqa: F811
    plan = build_catalog_preview(PlanningRequest.model_validate(copy.deepcopy(payload)))
    return {"id": "trip-1", "title": "Rome", "source": "manual", **plan}


def texts(groups):
    return {g["title"]: [i["text"] for i in g["items"]] for g in groups}


RAINY_HOT = {
    "kind": "forecast",
    "days": [
        {"date": "2027-04-12", "condition": "Rain", "high_c": 27, "low_c": 8, "rain_chance": 80},
        {"date": "2027-04-13", "condition": "Clear", "high_c": 29, "low_c": 14, "rain_chance": 5},
    ],
}


def test_rules_follow_the_weather_nights_and_plans(payload):  # noqa: F811
    plan = trip(payload)
    plan["days"][0]["activities"][0]["title"] = "St Peter's Basilica"
    groups = texts(rule_list(plan, RAINY_HOT))
    assert "Passport or ID" in groups["Essentials"]
    assert "Clothes for 3 days" in groups["Essentials"]
    assert groups["For the weather"] == [
        "Umbrella or light rain jacket",
        "Sunscreen, sunglasses and a hat",
        "Refillable water bottle",
        "A warm layer for mornings and evenings",
    ]
    assert "Something to cover shoulders and knees" in groups["For your plans"]


def test_past_year_weather_is_labelled_as_such(payload):  # noqa: F811
    past = {**RAINY_HOT, "kind": "past", "observed_year": 2026}
    groups = rule_list(trip(payload), past)
    reason = groups[1]["items"][0]["reason"]
    assert reason == "Rain on 1 of 2 days on these dates in 2026."


def test_without_weather_or_ai_the_list_still_works(payload, monkeypatch):  # noqa: F811
    monkeypatch.setattr(packing_module, "_weather", lambda plan: None)
    monkeypatch.setattr(packing_module, "configured", lambda feature: False)
    result = packing_list(PackingRequest(plan=trip(payload)))
    assert result["mode"] == "rules" and result["weather"] is None
    assert [g["title"] for g in result["groups"]][0] == "Essentials"


def test_ai_tips_are_added_deduplicated_and_failures_fall_back(payload, monkeypatch):  # noqa: F811
    monkeypatch.setattr(packing_module, "_weather", lambda plan: RAINY_HOT)
    monkeypatch.setattr(packing_module, "configured", lambda feature: True)
    seen = {}

    def fake(client, schema, name, instructions, body, **kw):
        seen.update(body)
        return AITips(
            tips=[
                AITip(text="Passport or ID", reason="Duplicate of the list."),
                AITip(text="Small coin purse", reason="Fountains and kiosks take coins."),
            ]
        )

    monkeypatch.setattr(packing_module, "structured", fake)
    result = packing_list(PackingRequest(plan=trip(payload)), client=_NoClient())
    assert result["mode"] == "ai"
    assert texts(result["groups"])["Suggested for this trip"] == ["Small coin purse"]
    assert set(seen) == {
        "city",
        "country",
        "start_date",
        "end_date",
        "stops",
        "weather",
        "already_listed",
    }

    def broken(*args, **kw):
        raise ProviderError("quota")

    monkeypatch.setattr(packing_module, "structured", broken)
    result = packing_list(PackingRequest(plan=trip(payload)), client=_NoClient())
    assert result["mode"] == "rules"


class _NoClient:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_slow_ai_tips_do_not_hold_back_the_list(payload, monkeypatch):  # noqa: F811
    import threading

    monkeypatch.setattr(packing_module, "_weather", lambda plan: RAINY_HOT)
    monkeypatch.setattr(packing_module, "configured", lambda feature: True)
    monkeypatch.setattr(packing_module, "TIPS_DEADLINE", 0.05)
    release = threading.Event()

    def slow(*args, **kw):
        release.wait(2)
        return AITips(tips=[AITip(text="Small coin purse", reason="Too late to be shown.")])

    monkeypatch.setattr(packing_module, "structured", slow)
    try:
        result = packing_list(PackingRequest(plan=trip(payload)), client=_NoClient())
    finally:
        release.set()
    assert result["mode"] == "rules"
    assert "Suggested for this trip" not in texts(result["groups"])
    assert texts(result["groups"])["Essentials"]
