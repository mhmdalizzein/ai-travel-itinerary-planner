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
        "cities",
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


def two_cities(payload):  # noqa: F811
    plan = trip(payload)
    florence = {
        "destination_id": 99,
        "city_name": "Florence",
        "country_code": "IT",
        "timezone_name": "Europe/Rome",
        "latitude": 43.77,
        "longitude": 11.25,
    }
    plan["planning"]["preferences"]["cities"] = [{"destination": florence, "days": 1}]
    return plan


def test_each_city_gets_its_own_weather_days(payload, monkeypatch):  # noqa: F811
    plan = two_cities(payload)
    asked = []

    def fake(lat, lon, tz, first, last):
        asked.append((round(lat), first.isoformat(), last.isoformat()))
        high = 30 if round(lat) == 42 else 18
        days = []
        day = first
        while day <= last:
            days.append(
                {"date": day.isoformat(), "condition": "Clear", "high_c": high, "low_c": 12}
            )
            day = day.fromordinal(day.toordinal() + 1)
        return {"kind": "forecast", "days": days}

    monkeypatch.setattr(packing_module, "trip_weather", fake)
    weather = packing_module._weather(plan)
    start = plan["details"]["start_date"]
    # Rome for the first two days, Florence for the last.
    assert asked[0][1] == start and asked[1][1] == asked[1][2] == plan["days"][2]["day_date"]
    assert [d["city"] for d in weather["days"]] == ["Rome", "Rome", "Florence"]
    groups = rule_list(plan, weather)
    found = {i["text"]: i["reason"] for g in groups for i in g["items"]}
    assert found["Sunscreen, sunglasses and a hat"] == "Highs up to 30° in Rome in the forecast."
    assert found["Clothes for both warmer and cooler cities"] == (
        "Highs 30° in Rome, 18° in Florence in the forecast."
    )
    assert "Rome → Florence" in found["A bag you can carry on a train or plane"]
    assert "Every hotel's address and booking" in found


def test_a_city_without_weather_leaves_the_others(payload, monkeypatch):  # noqa: F811
    plan = two_cities(payload)

    def fake(lat, lon, tz, first, last):
        if round(lat) == 44:
            raise ProviderError("down")
        return {
            "kind": "past",
            "observed_year": 2026,
            "days": [{"date": first.isoformat(), "condition": "Rain", "high_c": 20, "low_c": 9}],
        }

    monkeypatch.setattr(packing_module, "trip_weather", fake)
    weather = packing_module._weather(plan)
    assert weather["kind"] == "past" and weather["observed_year"] == 2026
    assert [d["city"] for d in weather["days"]] == ["Rome"]
