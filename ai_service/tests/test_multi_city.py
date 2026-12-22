import random

import pytest
from pydantic import ValidationError

from ai_service.day_frame import frame_days, is_frame
from ai_service.models import PlanningRequest
from ai_service.multi_city import city_of_day, join, leg_between, segments

ROME = {
    "destination_id": 1,
    "city_name": "Rome",
    "country_code": "IT",
    "timezone_name": "Europe/Rome",
    "latitude": 41.8933,
    "longitude": 12.4829,
}
FLORENCE = {
    "destination_id": 2,
    "city_name": "Florence",
    "country_code": "IT",
    "timezone_name": "Europe/Rome",
    "latitude": 43.7696,
    "longitude": 11.2558,
}
LONDON = {
    "destination_id": 3,
    "city_name": "London",
    "country_code": "GB",
    "timezone_name": "Europe/London",
    "latitude": 51.5072,
    "longitude": -0.1276,
}


def request(cities, days=5, budget="500.00"):
    return PlanningRequest.model_validate(
        {
            "details": {
                "destination": ROME,
                "start_date": "2027-05-10",
                "end_date": f"2027-05-{9 + days:02d}",
                "day_count": days,
                "budget_amount": budget,
                "currency_code": "EUR",
                "interests": [{"interest_id": 1, "name": "History"}],
            },
            "preferences": {
                "focus": ["History"],
                "pace": 2,
                "start": "09:30",
                "walking": "walk",
                "avoid": [],
                "exclude": "",
                "journey": {"arrive": "11:00", "depart": "", "by": "ground", "minutes": 60},
                "cities": cities,
            },
        }
    )


def test_each_city_gets_its_own_dates_budget_share_and_no_journey():
    parts = segments(request([{"destination": FLORENCE, "days": 2}]))
    assert [p.details.destination.city_name for p in parts] == ["Rome", "Florence"]
    assert [(str(p.details.start_date), str(p.details.end_date)) for p in parts] == [
        ("2027-05-10", "2027-05-12"),
        ("2027-05-13", "2027-05-14"),
    ]
    assert [p.details.budget_amount for p in parts] == ["300.00", "200.00"]
    assert all(p.preferences.journey is None and not p.preferences.cities for p in parts)


def test_cities_must_leave_days_for_the_first_and_appear_once():
    with pytest.raises(ValidationError, match="at least one day"):
        request([{"destination": FLORENCE, "days": 5}])
    with pytest.raises(ValidationError, match="each city once"):
        request([{"destination": ROME, "days": 2}])


def test_legs_between_cities_are_estimates_by_ground_or_air():
    by, minutes, how = leg_between(ROME, FLORENCE)
    assert by == "ground" and 180 <= minutes <= 300 and "train or coach" in how
    by, minutes, how = leg_between(ROME, LONDON)
    assert by == "flight" and minutes >= 300 and "flight" in how


def stop(n, title, start, end, city):
    return {
        "activity_id": f"place-{n}-0",
        "place_id": f"osm-{n}",
        "sequence_no": 1,
        "title": title,
        "start_time": start,
        "end_time": end,
        "travel_minutes_before": 10,
        "origin": "ai",
        "place": {
            "name": title,
            "latitude": city["latitude"] + 0.003,
            "longitude": city["longitude"],
        },
        "notes": "",
        "costs": [{"category": "activity", "estimated_amount": None, "estimate_source": "x"}],
    }


def city_plan(part, n):
    city = part.details.destination.model_dump()
    days = []
    for i in range(part.details.day_count):
        days.append(
            {
                "day_date": str(
                    part.details.start_date.replace(day=part.details.start_date.day + i)
                ),
                "day_title": f"{city['city_name']} day {i + 1}",
                "activities": [
                    stop(n * 10 + i, f"{city['city_name']} sight {i + 1}", "10:00", "11:30", city),
                    stop(
                        n * 10 + i + 5,
                        f"{city['city_name']} museum {i + 1}",
                        "14:00",
                        "15:30",
                        city,
                    ),
                ],
            }
        )
    return {
        "id": "trip-x",
        "title": f"Your {city['city_name']} trip",
        "source": "manual",
        "details": part.details.model_dump(mode="json", exclude_none=True),
        "days": days,
        "planning": {
            "method": "ai",
            "routes": "checked",
            "preferences": {
                **part.preferences.model_dump(),
                "stay": {
                    "label": f"Hotel {city['city_name']} ★★★",
                    "latitude": city["latitude"],
                    "longitude": city["longitude"],
                },
            },
        },
    }


def test_joined_trip_moves_between_cities_and_uses_each_citys_hotel(map_search):
    req = request([{"destination": FLORENCE, "days": 2}])
    plans = [city_plan(p, n) for n, p in enumerate(segments(req))]
    trip = join(req, plans)
    assert trip["title"] == "Rome and Florence"
    assert trip["details"]["start_date"] == "2027-05-10" and len(trip["days"]) == 5
    prefs = trip["planning"]["preferences"]
    assert prefs["cities"][0]["destination"]["city_name"] == "Florence"
    assert prefs["cities"][0]["stay"]["label"] == "Hotel Florence ★★★"
    assert prefs["stay"]["label"] == "Hotel Rome ★★★" and prefs["journey"]["arrive"] == "11:00"

    where = city_of_day(trip)
    assert [w[0]["city_name"] for w in where] == ["Rome"] * 3 + ["Florence"] * 2
    assert [w[3] for w in where] == [True, False, False, True, False]

    move = [a["title"] for a in trip["days"][3]["activities"]]
    assert move[:3] == [
        "Check out of Hotel Rome",
        "Train or coach to Florence",
        "Check in at Hotel Florence",
    ]
    assert "Florence sight 1" in move  # the afternoon is spent in the new city
    assert trip["days"][3]["activities"][1]["costs"][0]["estimated_amount"] is None
    # The evening before, you go back to the Rome hotel; in Florence, to the Florence hotel.
    assert trip["days"][2]["activities"][-1]["title"] == "Back to Hotel Rome"
    assert trip["days"][4]["activities"][-1]["title"] == "Back to Hotel Florence"
    # The first day still starts with the arrival the traveller entered.
    assert trip["days"][0]["activities"][0]["title"].startswith("Travel from")

    # Framing again (as after every chat change) rebuilds the same moves, not doubles.
    again = frame_days(trip, None, rng=random.Random(1))
    assert [a["title"] for a in again["days"][3]["activities"] if is_frame(a)][:3] == move[:3]
    ids = [a["activity_id"] for d in again["days"] for a in d["activities"]]
    assert len(ids) == len(set(ids))


def test_arriving_around_midday_puts_lunch_first(map_search):
    req = request([{"destination": FLORENCE, "days": 2}])
    plans = [city_plan(p, n) for n, p in enumerate(segments(req))]
    first = plans[1]["days"][0]["activities"]
    lunch = stop(99, "Lunch at Trattoria Mario", "12:30", "13:30", FLORENCE)
    first[1:1] = [lunch]  # sight 10:00, lunch 12:30, museum 14:00
    day = join(req, plans)["days"][3]["activities"]
    titles = [a["title"] for a in day]
    at = titles.index("Check in at Hotel Florence")
    assert titles[at + 1 : at + 4] == [
        "Lunch at Trattoria Mario",
        "Florence sight 1",
        "Florence museum 1",
    ]
    times = [(a["start_time"], a["end_time"]) for a in day[at + 1 : at + 4]]
    assert all(s < e for s, e in times) and all(
        times[i][1] <= times[i + 1][0] for i in range(len(times) - 1)
    )
    assert times[0][0] < "14:00"  # lunch at lunchtime, not mid-afternoon


def test_a_change_on_a_later_city_day_looks_for_places_in_that_city(monkeypatch):
    from ai_service import discovery
    from ai_service.catalog_edits import candidates

    asked = []
    monkeypatch.setattr(
        discovery, "discover_places", lambda dest, *a: asked.append(dest.city_name) or []
    )
    plan = {
        "details": {"destination": {"destination_id": 1, "city_name": "Granada"}},
        "planning": {
            "method": "discovery",
            "preferences": {
                "exclude": "",
                "cities": [
                    {
                        "destination": {
                            "destination_id": 2,
                            "city_name": "Seville",
                            "country_code": "ES",
                            "timezone_name": "Europe/Madrid",
                        },
                        "days": 1,
                    }
                ],
            },
        },
        "days": [{}, {}, {}],
    }

    class Body:
        _discovery_places = None
        day_number = 3

    Body.plan = plan
    candidates(Body())
    assert asked == ["Seville"]


def test_a_compact_old_town_still_fills_every_day():
    from ai_service.discovery import geographic_groups

    # Six sights within about 500 m of each other (as in Florence's centre).
    places = [
        {
            "id": f"s{n}",
            "name": f"Sight {n}",
            "latitude": 43.7690 + n * 0.0008,
            "longitude": 11.2550,
        }
        for n in range(6)
    ]
    groups = geographic_groups(places, 2)
    assert len(groups) == 2
    assert sorted(len(g["places"]) for g in groups) == [3, 3]
    assert {p["id"] for g in groups for p in g["places"]} == {p["id"] for p in places}
    # Too few places to split stays one day rather than two thin ones.
    assert len(geographic_groups(places[:3], 2)) == 1


def test_a_place_named_only_in_a_foreign_script_is_skipped():
    from ai_service.local_places import readable

    assert not readable("Для завтрака", "Для завтрака, Via Roma, Florence, Tuscany, Italy")
    assert readable("Caffè Gilli", "Caffè Gilli, Via Roma, Florence, Tuscany, Italy")
    assert readable("喫茶店", "喫茶店, Taito, Tokyo, Japan")
    assert readable("Кафе", "Кафе, Arbat, Moscow, Russia")
    assert readable("مطعم", "مطعم, Hamra, Beirut, Lebanon")


def test_a_name_written_all_in_lower_case_is_capitalised():
    from ai_service.local_places import _clean_name

    assert _clean_name({"name": "wine lover bairro alto"}) == "Wine Lover Bairro Alto"
    assert _clean_name({"name": "Copenhagen coffee lab"}) == "Copenhagen coffee lab"
    assert _clean_name({"name": "喫茶店"}) == "喫茶店"


def test_interests_named_for_one_city_reach_only_that_city():
    from ai_service.multi_city import for_city

    text = "Art and food. In Florence: the Uffizi, Ponte Vecchio. In Venice: Doge's Palace. Quiet evenings."
    assert (
        for_city(text, "Florence")
        == "Art and food. In Florence: the Uffizi, Ponte Vecchio. Quiet evenings."
    )
    assert for_city(text, "Venice") == "Art and food. In Venice: Doge's Palace. Quiet evenings."
    assert for_city(text, "Rome") == "Art and food. Quiet evenings."
    assert for_city("Museums and parks.", "Rome") == "Museums and parks."
