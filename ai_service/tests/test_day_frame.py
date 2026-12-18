import copy
import random

import pytest

from ai_service.day_frame import frame_days, is_frame, unframe
from ai_service.tests.test_local_places import LAT, LON, hit

HOTEL = {"label": "Hotel Cedar ★★★", "latitude": LAT, "longitude": LON}


def stop(n, title, start, end, lat, lon, travel=10):
    return {
        "activity_id": f"stop-{n}",
        "place_id": f"wiki-en-{n}",
        "sequence_no": n,
        "title": title,
        "start_time": start,
        "end_time": end,
        "travel_minutes_before": travel,
        "origin": "ai",
        "place": {"name": title, "latitude": lat, "longitude": lon},
        "notes": "",
        "costs": [{"category": "activity", "estimated_amount": None, "estimate_source": "x"}],
    }


def trip(stay=HOTEL):
    return {
        "details": {"destination": {"city_name": "Beirut"}, "currency_code": "EUR"},
        "planning": {"method": "ai", "preferences": {"stay": stay, "interests_text": ""}},
        "days": [
            {
                "day_date": "2027-05-04",
                "day_title": "Old town",
                "activities": [
                    stop(1, "Martyrs' Square", "10:00", "10:30", LAT + 0.002, LON),
                    {
                        "activity_id": "break-1",
                        "place_id": None,
                        "sequence_no": 2,
                        "title": "Lunch at Kampai",
                        "start_time": "12:00",
                        "end_time": "13:00",
                        "travel_minutes_before": None,
                        "origin": "ai",
                        "place": None,
                        "notes": "",
                        "costs": [],
                    },
                    stop(3, "Mosque", "14:00", "15:00", LAT + 0.004, LON),
                ],
            },
            {"day_date": "2027-05-05", "day_title": "Open", "activities": []},
        ],
    }


def answers(map_search):
    map_search.answers["cafe"] = [
        hit("Kalei Coffee", "amenity", "cafe", osm_id=7, website="https://kalei.example")
    ]
    map_search.answers["restaurant"] = [
        hit("Kampai", "amenity", "restaurant", lat=LAT + 0.004, osm_id=9),  # lunch already
        hit("Em Sherif", "amenity", "restaurant", lat=LAT + 0.0045, osm_id=10, cuisine="lebanese"),
        hit("Far Away Grill", "amenity", "restaurant", lat=LAT + 0.05, osm_id=11),
    ]


def test_a_day_gets_breakfast_dinner_and_the_way_back_to_the_hotel(map_search):
    answers(map_search)
    plan = frame_days(trip(), None, rng=random.Random(1))
    day = plan["days"][0]["activities"]
    titles = [a["title"] for a in day]
    assert titles[0] == "Breakfast at Kalei Coffee"
    assert day[0]["end_time"] <= "09:40"  # finished before leaving for the first stop
    assert titles[-2] == "Dinner at Em Sherif"  # not the lunch restaurant, not across town
    assert day[-2]["start_time"] >= "19:00"
    assert titles[-1] == "Back to Hotel Cedar"
    assert (
        "openstreetmap.org/node/10" in day[-2]["notes"] and "Nothing is booked" in day[-2]["notes"]
    )
    assert [a["sequence_no"] for a in day] == list(range(1, len(day) + 1))
    assert plan["days"][1]["activities"] == []  # an open day stays open


def test_framing_again_replaces_rather_than_stacks(map_search):
    answers(map_search)
    once = frame_days(trip(), None, rng=random.Random(1))
    twice = frame_days(once, None, rng=random.Random(1))
    assert len(twice["days"][0]["activities"]) == len(once["days"][0]["activities"])
    core = unframe(twice)["days"][0]["activities"]
    assert [a["title"] for a in core] == ["Martyrs' Square", "Lunch at Kampai", "Mosque"]
    assert not any(is_frame(a) for a in core)


def test_without_map_results_or_hotel_the_day_is_left_as_planned():
    plan = frame_days(trip(stay=None), None)
    assert [a["title"] for a in plan["days"][0]["activities"]] == [
        "Martyrs' Square",
        "Lunch at Kampai",
        "Mosque",
    ]


def test_the_switch_turns_it_off(map_search, monkeypatch):
    answers(map_search)
    monkeypatch.setenv("DAY_FRAME", "0")
    assert len(frame_days(trip(), None)["days"][0]["activities"]) == 3


ROME = {"city_name": "Rome", "country_code": "IT", "latitude": 41.9028, "longitude": 12.4964}
TERMINI = {"label": "Hotel Termini ★★★", "latitude": 41.901, "longitude": 12.5}


def rome_trip(journey):
    plan = trip(stay=TERMINI)
    plan["details"] = {"destination": ROME, "currency_code": "EUR"}
    plan["planning"]["preferences"]["origin"] = "Beirut, Lebanon"
    plan["planning"]["preferences"]["journey"] = journey
    morning = [
        stop(1, "Colosseum", "09:30", "11:30", 41.8902, 12.4922, travel=15),
        stop(2, "Roman Forum", "11:45", "13:15", 41.8925, 12.4853, travel=5),
        stop(3, "Pantheon", "15:30", "16:30", 41.8986, 12.4769, travel=20),
    ]
    plan["days"] = [
        {"day_date": "2027-05-04", "day_title": "Ancient Rome", "activities": morning},
        {
            "day_date": "2027-05-05",
            "day_title": "Last morning",
            "activities": [
                stop(4, "Trevi Fountain", "09:30", "10:00", 41.9009, 12.4833, travel=15),
                stop(5, "Spanish Steps", "10:15", "10:45", 41.9057, 12.4823, travel=10),
                stop(6, "Villa Borghese", "14:00", "15:30", 41.9142, 12.4923, travel=15),
            ],
        },
    ]
    return plan


def test_arrival_and_return_flights_shape_the_first_and_last_day():
    journey = {
        "arrive": "11:30",
        "depart": "17:00",
        "by": "flight",
        "airport": "FCO",
        "abroad": True,
    }
    plan = frame_days(rome_trip(journey), None)
    first = [a["title"] for a in plan["days"][0]["activities"]]
    assert first[0].startswith("Land at ") and "(FCO)" in first[0]
    assert first[1] == "Taxi to Hotel Termini" and first[2] == "Check in at Hotel Termini"
    # The morning's visits move to after check-in instead of being dropped.
    acts = plan["days"][0]["activities"]
    colosseum = next(a for a in acts if a["title"] == "Colosseum")
    assert colosseum["start_time"] >= acts[2]["end_time"]
    assert "Taxi fare about EUR" in acts[1]["notes"]
    taxi = plan["days"][0]["activities"][1]
    assert "estimate" in taxi["costs"][0]["estimate_source"]
    last = plan["days"][1]["activities"]
    titles = [a["title"] for a in last]
    assert titles[-1] == "At the airport · flight at 17:00"
    assert last[-1]["start_time"] == "14:30"  # 2 h 30 min before an international flight
    assert titles[-3] == "Collect your bags at Hotel Termini"
    assert "Villa Borghese" not in titles and "Spanish Steps" in titles
    assert not any(t.startswith("Dinner") or t.startswith("Back to") for t in titles)
    # Every entry follows the last without overlapping.
    for day in plan["days"]:
        acts = day["activities"]
        for a, b in zip(acts, acts[1:]):
            assert a["end_time"] <= b["start_time"], (a["title"], b["title"])


def test_a_late_arrival_only_gets_you_to_the_hotel():
    journey = {"arrive": "21:40", "depart": "", "by": "flight", "minutes": 0, "abroad": True}
    titles = [a["title"] for a in frame_days(rome_trip(journey), None)["days"][0]["activities"]]
    assert titles[1:] == ["Taxi to Hotel Termini", "Check in at Hotel Termini"]


def test_by_train_or_taxi_the_trip_starts_with_the_ride(map_search):
    journey = {"arrive": "12:00", "depart": "18:00", "by": "ground", "minutes": 75, "abroad": False}
    plan = frame_days(rome_trip(journey), None)
    first = plan["days"][0]["activities"][0]
    assert (first["title"], first["start_time"], first["end_time"]) == (
        "Travel from Beirut, Lebanon",
        "10:45",
        "12:00",
    )
    assert plan["days"][1]["activities"][-1]["title"] == "Travel home to Beirut, Lebanon"


def test_entering_times_reports_what_no_longer_fits(monkeypatch):
    from ai_service import day_frame

    monkeypatch.setattr(day_frame, "reframe", lambda plan, client=None: frame_days(plan, None))
    journey = {"arrive": "11:30", "depart": "", "by": "flight", "minutes": 0, "abroad": True}
    plan = rome_trip({})
    _, removed = day_frame.set_journey(plan, journey)
    # Shifted to the afternoon, the last visit no longer ends by 18:30.
    assert removed == [{"day": 1, "title": "Pantheon"}]


def test_frame_entries_use_only_cost_categories_the_server_accepts(map_search):
    answers(map_search)
    journey = {"arrive": "11:30", "depart": "17:00", "by": "flight", "airport": "FCO"}
    plan = frame_days(rome_trip(journey), None)
    plan2 = frame_days(trip(), None)
    for day in [*plan["days"], *plan2["days"]]:
        for a in filter(is_frame, day["activities"]):
            assert {c["category"] for c in a["costs"]} <= {"activity", "food", "local_travel"}


def test_entering_times_leaves_the_days_between_untouched(monkeypatch, map_search):
    from ai_service import day_frame

    answers(map_search)
    monkeypatch.setattr(day_frame, "reframe", lambda plan, client=None: frame_days(plan, None))
    plan = rome_trip({})
    plan["days"].insert(1, copy.deepcopy(plan["days"][0]))
    plan["days"][1]["day_date"] = "2027-05-05"
    plan = frame_days(plan, None)
    changed, _ = day_frame.set_journey(plan, {"arrive": "11:30", "depart": "17:00", "by": "flight"})
    assert changed["days"][1] == plan["days"][1]


def test_a_locked_dinner_survives_a_rebuild_and_a_locked_stop_blocks_booked_times(
    map_search, monkeypatch
):
    from ai_service import day_frame
    from ai_service.locks import LockConflict

    answers(map_search)
    plan = frame_days(trip(), None, rng=random.Random(1))
    dinner = next(a for a in plan["days"][0]["activities"] if a["title"].startswith("Dinner"))
    plan["planning"]["preferences"]["locks"] = {dinner["activity_id"]: "place"}
    map_search.answers["restaurant"] = [
        hit("Somewhere New", "amenity", "restaurant", lat=LAT + 0.004, osm_id=20)
    ]
    again = frame_days(plan, None, rng=random.Random(2))
    kept = [a for a in again["days"][0]["activities"] if a["activity_id"] == dinner["activity_id"]]
    assert kept and kept[0]["title"] == "Dinner at Em Sherif"

    monkeypatch.setattr(day_frame, "reframe", lambda plan, client=None: frame_days(plan, None))
    rome = rome_trip({})
    rome["planning"]["preferences"]["locks"] = {"stop-1": "time"}  # the 09:30 Colosseum
    with pytest.raises(LockConflict, match="Colosseum"):
        day_frame.set_journey(rome, {"arrive": "11:30", "by": "flight", "airport": "FCO"})


def test_breakfast_skips_pizzerias_and_bars_the_map_calls_cafes(map_search):
    answers(map_search)
    map_search.answers["cafe"] = [
        hit("Pizzeria Napoli Caffè", "amenity", "cafe", osm_id=71),
        hit("Cocktail Bar Luna", "amenity", "cafe", osm_id=72),
        hit("Kalei Coffee", "amenity", "cafe", osm_id=7, website="https://kalei.example"),
    ]
    for seed in range(5):
        plan = frame_days(trip(), None, rng=random.Random(seed))
        assert plan["days"][0]["activities"][0]["title"] == "Breakfast at Kalei Coffee"


def test_clock_accepts_fractions_of_a_minute():
    # Ride and walk estimates can be fractions; a time must still print (New York crash).
    from ai_service.day_frame import _clock
    from ai_service.generation import _hhmm
    from ai_service.planner import clock

    assert _clock(615.6) == "10:16"
    assert _hhmm(615.4) == "10:15"
    assert clock(59.5) == "01:00"


def test_after_dinner_a_short_walk_to_a_listed_viewpoint(map_search):
    answers(map_search)
    map_search.answers["viewpoint"] = [
        hit("Far Lookout", "tourism", "viewpoint", lat=LAT + 0.05, osm_id=20),
        hit("Corniche Lookout", "tourism", "viewpoint", lat=LAT + 0.006, osm_id=21),
    ]
    day = frame_days(trip(), None, rng=random.Random(1))["days"][0]["activities"]
    titles = [a["title"] for a in day]
    assert titles[-3:] == [
        "Dinner at Em Sherif",
        "Evening walk to Corniche Lookout",  # the close one, not across town
        "Back to Hotel Cedar",
    ]
    walk = day[-2]
    assert walk["start_time"] >= day[-3]["end_time"] and walk["end_time"] <= "22:30"
    assert "openstreetmap.org/node/21" in walk["notes"] and "Optional" in walk["notes"]
    # An open-air viewpoint has no ticket; a deck, tower or terrace keeps its fee unknown.
    assert walk["costs"][0]["estimated_amount"] == "0.00"
    from ai_service.day_frame import _evening_cost

    assert _evening_cost("viewpoint", "Sky Deck Terrace")["estimated_amount"] is None
    assert "Corniche Lookout" in day[-1]["notes"]  # the way back starts from the walk


def test_a_square_when_there_is_no_viewpoint_and_bars_only_for_nightlife(map_search):
    answers(map_search)
    map_search.answers["square"] = [
        hit("Nejmeh Square", "place", "square", lat=LAT + 0.005, osm_id=30)
    ]
    map_search.answers["bar"] = [hit("Kissproof", "amenity", "bar", lat=LAT + 0.005, osm_id=31)]
    day = frame_days(trip(), None, rng=random.Random(1))["days"][0]["activities"]
    assert day[-2]["title"] == "Evening walk to Nejmeh Square"
    assert day[-2]["costs"][0]["estimated_amount"] == "0.00"
    night = trip()
    night["planning"]["preferences"]["interests_text"] = "history and nightlife"
    day = frame_days(night, None, "history and nightlife", rng=random.Random(1))["days"][0]
    assert day["activities"][-2]["title"] == "Drinks at Kissproof"


def test_quiet_evenings_and_written_exclusions_skip_the_evening_walk(map_search):
    answers(map_search)
    map_search.answers["viewpoint"] = [
        hit("Corniche Lookout", "tourism", "viewpoint", lat=LAT + 0.006, osm_id=21)
    ]
    quiet = trip()
    quiet["planning"]["preferences"]["day_style"] = "Relaxed mornings. Evenings free."
    titles = [a["title"] for a in frame_days(quiet, None)["days"][0]["activities"]]
    assert titles[-2:] == ["Dinner at Em Sherif", "Back to Hotel Cedar"]
    titles = [
        a["title"]
        for a in frame_days(trip(), None, exclusion="viewpoints")["days"][0]["activities"]
    ]
    assert not any(t.startswith("Evening walk") for t in titles)


def test_a_change_keeps_the_days_meals_when_they_still_fit(map_search):
    from ai_service.day_frame import meals_of

    map_search.answers["cafe"] = [hit("Kalei Coffee", "amenity", "cafe", osm_id=7)]
    map_search.answers["restaurant"] = [
        hit("Em Sherif", "amenity", "restaurant", lat=LAT + 0.0045, osm_id=10),
        hit("Liza", "amenity", "restaurant", lat=LAT + 0.0046, osm_id=12),
    ]
    had = {("2027-05-04", "dinner"): "Liza", ("2027-05-04", "breakfast"): "Kalei Coffee"}
    # Without a preference the nearer Em Sherif wins; with one, the day keeps Liza.
    plain = frame_days(trip(), None, rng=random.Random(1))
    kept = frame_days(trip(), None, rng=random.Random(1), prefer=had)
    assert "Dinner at Em Sherif" in [a["title"] for a in plain["days"][0]["activities"]]
    assert "Dinner at Liza" in [a["title"] for a in kept["days"][0]["activities"]]
    assert meals_of(kept) == had
    # A dinner that is no longer an option is simply chosen again.
    gone = frame_days(
        trip(), None, rng=random.Random(1), prefer={**had, ("2027-05-04", "dinner"): "Closed"}
    )
    assert "Dinner at Em Sherif" in [a["title"] for a in gone["days"][0]["activities"]]


def test_an_edit_never_adds_meals_to_a_plan_made_without_them(monkeypatch):
    from ai_service import day_frame

    called = []
    monkeypatch.setattr(day_frame, "reframe", lambda plan, **k: called.append(1) or plan)

    class Request:
        def __init__(self, plan):
            self.plan = plan

        def model_copy(self, update):
            return Request(update["plan"])

    bare = {"days": [{"activities": [{"activity_id": "place-1", "costs": []}]}]}
    result = day_frame.around_edit(lambda r: {"plan": r.plan})(Request(bare))
    assert [a["activity_id"] for a in result["plan"]["days"][0]["activities"]] == ["place-1"]
    assert not called


@pytest.mark.parametrize(
    ("pace", "note"),
    [(3, "Fill my free time"), (2, "Your pace keeps this time free on purpose")],
)
def test_free_time_suggests_filling_it_only_when_the_pace_has_room(map_search, pace, note):
    answers(map_search)
    plan = trip()
    plan["planning"]["preferences"]["pace"] = pace
    day = frame_days(plan, None, rng=random.Random(1))["days"][0]["activities"]
    free = next(a for a in day if a["title"].startswith("Free time"))
    assert note in free["notes"]
