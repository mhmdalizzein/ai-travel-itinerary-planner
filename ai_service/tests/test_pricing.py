import copy

import pytest

from ai_service.pricing import price_plan


def act(title, place=True, costs=None, notes=""):
    return {
        "activity_id": f"a-{abs(hash(title)) % 10**8}",
        "title": title,
        "place": {"name": title, "latitude": 41.9, "longitude": 12.5} if place else None,
        "notes": notes,
        "costs": costs
        if costs is not None
        else [{"category": "activity", "estimated_amount": None, "estimate_source": "Check"}],
    }


def food(title):
    return act(
        title,
        place=False,
        costs=[{"category": "food", "estimated_amount": None, "estimate_source": "x"}],
    )


def plan(currency="EUR", country="IT"):
    return {
        "details": {
            "currency_code": currency,
            "destination": {"city_name": "Rome", "country_code": country, "country_name": "Italy"},
        },
        "days": [
            {
                "day_date": "2027-04-12",
                "activities": [
                    food("Breakfast at Caffè Uno"),
                    act("Colosseum"),
                    act("Piazza Navona"),
                    food("Lunch at Trattoria Due"),
                    act("Pizzeria Tre", notes="Restaurant · pizza cuisine. Found on OpenStreetMap"),
                    act(
                        "Capitoline Museums",
                        costs=[
                            {
                                "category": "activity",
                                "estimated_amount": "18.00",
                                "estimate_source": "Listed",
                            }
                        ],
                    ),
                    act("Something unusual"),
                    food("Dinner at Osteria Quattro"),
                    act(
                        "Taxi to Hotel",
                        place=False,
                        costs=[
                            {
                                "category": "local_travel",
                                "estimated_amount": None,
                                "estimate_source": "Taxi: about EUR 25–35 (estimate from distance and typical metered rates)",
                            }
                        ],
                    ),
                ],
            }
        ],
    }


@pytest.fixture(autouse=True)
def estimates_on(monkeypatch):
    monkeypatch.setenv("PRICE_ESTIMATES", "1")


def amounts(p):
    return {
        a["title"]: [(c["category"], c["estimated_amount"]) for c in a["costs"]]
        for a in p["days"][0]["activities"]
    }


def test_every_kind_gets_a_labelled_estimate_and_real_prices_are_kept():
    p = price_plan(plan())
    got = amounts(p)
    assert got["Breakfast at Caffè Uno"] == [("food", "10.00")]
    assert got["Colosseum"] == [("activity", "16.00")]
    assert got["Piazza Navona"] == [("activity", "0.00")]
    assert got["Lunch at Trattoria Due"] == [("food", "20.00")]
    assert got["Pizzeria Tre"] == [("food", "20.00")]
    assert got["Capitoline Museums"] == [("activity", "18.00")]
    assert got["Something unusual"] == [("activity", None)]
    assert got["Dinner at Osteria Quattro"] == [("food", "32.00")]
    assert got["Taxi to Hotel"] == [("local_travel", "30.00")]
    for a in p["days"][0]["activities"]:
        for c in a["costs"]:
            if c["estimated_amount"] and a["title"] != "Capitoline Museums":
                assert c["estimate_source"].startswith("Estimate")
                assert len(c["estimate_source"]) <= 100
    assert "not a quote" in p["days"][0]["activities"][1]["costs"][0]["estimate_source"]


def test_prices_follow_the_country_level_and_the_trip_currency():
    cheap = amounts(price_plan(plan(country="LB")))
    assert cheap["Colosseum"] == [("activity", "4.00")]
    dollars = amounts(price_plan(plan(currency="USD")))
    assert dollars["Colosseum"] == [("activity", "17.00")]
    # A currency we cannot convert stays "to confirm" rather than guessed.
    unknown = amounts(price_plan(plan(currency="XAF")))
    assert unknown["Colosseum"] == [("activity", None)]


def test_estimates_are_stable_and_can_be_switched_off(monkeypatch):
    once = price_plan(plan())
    assert price_plan(copy.deepcopy(once)) == once
    monkeypatch.setenv("PRICE_ESTIMATES", "0")
    assert price_plan(plan()) == plan()


def test_hills_and_temples_inside_ticketed_sites_are_not_called_free():
    from ai_service.pricing import kind_of

    for title in ["Palatine Hill", "Temple of Saturn", "Acropolis of Athens"]:
        assert kind_of({"title": title, "place": {}, "notes": "", "costs": []}) == "museum"
    assert kind_of({"title": "Piazza Venezia", "place": {}, "notes": "", "costs": []}) == "free"


def test_outdoor_arches_and_gates_are_usually_free():
    from ai_service.pricing import kind_of

    def kind(title):
        return kind_of({"title": title, "place": {}, "notes": "", "costs": []})

    assert kind("Arch of Constantine") == "free"
    assert kind("Brandenburg Gate") == "free"
    assert kind("Archaeological Museum") == "museum"
