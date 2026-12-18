"""The rest of the day around the sightseeing: breakfast, dinner, an evening walk and the way back.

The sightseeing core (start time to 18:30) is planned and validated as before. The frame is
added after it, marked by activity ids starting with "frame-": validators treat these as
meals and logistics, and edits strip and rebuild them so editing rules stay unchanged.
Places come from OpenStreetMap; nothing is booked and no price is invented.
"""

import copy
import math
import os
import random
import re
from uuid import uuid4

from .local_places import CATEGORIES, meal_options, search_category
from .locks import guard, locks_of
from .planner import LONG_WALK, distance_km, stay_leg
from .pricing import price_plan
from .providers import ProviderError

FRAME = "frame-"
DINNER = 19 * 60
LATEST_DINNER = 20 * 60 + 30
EVENING_END = 22 * 60 + 30  # the after-dinner walk is over by then
EVENING_KM = 0.9
# The traveller asked for quiet evenings: dinner, then back to the hotel.
QUIET_EVENINGS = re.compile(
    r"evenings?\s+(?:free|off|at the hotel)|early\s+nights?|no\s+(?:evening|night)|"
    r"quiet\s+evenings?|rest in the evening",
    re.I,
)
NIGHTLIFE = re.compile(r"nightlife|\bbars?\b|cocktails?|\bpubs?\b|live music|\bjazz\b", re.I)
SQUARE = {
    "key": "square",
    "label": "Square",
    "query": "square",
    "kinds": {"place:square", "highway:pedestrian"},
    "tag": "Walking",
    "minutes": 45,
    "reach": 0.1,
}


def _evening_spot(anchor, day_date, start, client, interests, exclusion, skip, rng):
    """A listed place close to dinner for an after-dinner walk, or None.

    Bars only when the traveller wrote about nightlife; otherwise a viewpoint, then a square.
    Every candidate is a named OpenStreetMap place within a short walk of the restaurant.
    """
    from .discovery import written_exclusions
    from .hours import not_closed

    # "Viewpoints" leaves out a viewpoint: compare without a plural s.
    excluded = [re.sub(r"s$", "", t.lower()) for t in written_exclusions(exclusion) if len(t) > 2]
    keys = ["bar"] if NIGHTLIFE.search(interests or "") else []
    cats = [c for k in keys + ["viewpoint"] for c in CATEGORIES if c["key"] == k] + [SQUARE]
    for cat in cats:
        if any(t in cat["label"].lower() or t in cat["query"] for t in excluded):
            continue
        try:
            found = search_category(
                cat, anchor["latitude"], anchor["longitude"], client, interests, rng
            )
        except ProviderError:
            continue
        found = [
            f
            for f in found
            if f["_km"] <= EVENING_KM
            and f["name"] not in skip
            and not any(t in f"{f['name']} {f['description']}".lower() for t in excluded)
        ]
        found = not_closed(found, day_date, start, start + 45)
        if found:
            return found[0], cat["key"]
    return None, None


def is_frame(activity):
    return str(activity.get("activity_id", "")).startswith(FRAME)


def _minute(value):
    h, m = value.split(":")
    return int(h) * 60 + int(m)


def _clock(value):
    # Walking and ride estimates can be fractions of a minute.
    value = max(0, min(int(round(value)), 23 * 60 + 59))
    return f"{value // 60:02d}:{value % 60:02d}"


def _up5(value):
    return int(math.ceil(value / 5) * 5)


def _point(place):
    if not isinstance(place, dict):
        return None
    lat, lon = place.get("latitude"), place.get("longitude")
    if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
        return {"latitude": float(lat), "longitude": float(lon), "name": place.get("name", "")}
    return None


def _walk(a, b):
    return max(1, round(distance_km(a, b) * 1.3 / 4.8 * 60))


def unframe(plan):
    """A copy of the plan without breakfast/dinner/return entries, numbered again."""
    clean = copy.deepcopy(plan)
    for day in clean.get("days", []):
        day["activities"] = [a for a in day.get("activities", []) if not is_frame(a)]
        for n, a in enumerate(day["activities"], start=1):
            a["sequence_no"] = n
    return clean


def _entry(kind, title, start, end, notes, travel=0, cost=None):
    return {
        "activity_id": f"{FRAME}{kind}-{uuid4().hex[:12]}",
        "place_id": None,
        "sequence_no": 0,
        "title": title[:150],
        "start_time": _clock(start),
        "end_time": _clock(end),
        "travel_minutes_before": travel,
        "origin": "user",
        "place": None,
        "notes": notes[:1000],
        "costs": [
            cost
            or {"category": "food", "estimated_amount": None, "estimate_source": "Price to confirm"}
        ],
    }


def _named(option, day=None, start=None, end=None):
    from .hours import hours_phrase

    return (
        f"{option['description']}. Listed on OpenStreetMap: {option['source']}"
        + (f" · {option['website']}" if option.get("website") else "")
        + ". Nothing is booked."
        + (
            hours_phrase(option, day, start, end)
            if day and start is not None
            else " Check opening hours before you go."
        )
    )


def _number(day):
    # Nothing may run past midnight or end before it starts; such entries are left off.
    day["activities"] = [
        a
        for a in day["activities"]
        if not is_frame(a) or _minute(a["end_time"]) > _minute(a["start_time"])
    ]
    for n, a in enumerate(day["activities"], start=1):
        a["sequence_no"] = n


def meals_of(plan):
    """{(date, "breakfast"|"dinner"): place name} for the meals a plan already has."""
    found = {}
    for day in plan.get("days", []):
        for a in day.get("activities", []):
            kind = str(a.get("activity_id", "")).split("-")[1] if is_frame(a) else ""
            m = re.match(r"(?:breakfast|dinner) at (.+)$", a.get("title", ""), re.I)
            if kind in ("breakfast", "dinner") and m:
                found[(day.get("day_date"), kind)] = m.group(1)
    return found


def frame_days(plan, client, interests="", exclusion="", rng=None, prefer=None):
    """Add breakfast, dinner, an evening walk and the return to the hotel to every planned day.

    `prefer` names the meals a day had before a change: when one is still a fitting option,
    it is kept, so a change elsewhere in the day does not pick a new restaurant.
    """
    prefer = prefer or {}
    if os.environ.get("DAY_FRAME") == "0":
        return price_plan(plan)
    rng = rng or random.Random()
    # A locked breakfast or dinner is kept as it is instead of being chosen again.
    lock_modes = locks_of(plan)
    held = {
        (d["day_date"], a["activity_id"].split("-")[1]): (
            copy.deepcopy(a),
            lock_modes[a["activity_id"]],
        )
        for d in plan.get("days", [])
        for a in d.get("activities", [])
        if is_frame(a)
        and a["activity_id"] in lock_modes
        and a["activity_id"].split("-")[1] in ("breakfast", "dinner")
    }
    plan = unframe(plan)
    prefs = (plan.get("planning") or {}).get("preferences") or {}
    used = {
        m.group(1)
        for d in plan.get("days", [])
        for a in d.get("activities", [])
        for m in [re.search(r"lunch at (.+)$", a.get("title", ""), re.I)]
        if m
    } | {
        re.sub(r"^(?:breakfast|dinner) at ", "", entry["title"], flags=re.I)
        for entry, _ in held.values()
    }
    cafe_cat = next(c for c in CATEGORIES if c["key"] == "cafe")
    # On a multi-city trip each day has its own city and hotel.
    from .multi_city import city_of_day

    where = city_of_day(plan)
    stays, cafes = {}, {}

    def stay_of(index, raw):
        if index not in stays:
            point = _point(raw) if raw else None
            if point:
                point["name"] = (
                    re.sub(r"\s*★+$", "", raw.get("label", "your hotel")) or "your hotel"
                )
            stays[index] = point
        return stays[index]

    def breakfast_near(index, stay):
        if index in cafes:
            return cafes[index]
        found = []
        if stay:
            try:
                found = [
                    c
                    for c in search_category(
                        cafe_cat, stay["latitude"], stay["longitude"], client, interests, rng
                    )
                    if c["_km"] <= 0.6
                    and not re.search(
                        # Not breakfast places, even when the map calls them a café.
                        r"bubble tea|ice cream|juice|shisha|hookah|\bgelat|\bice\b|pizz|burger|"
                        r"kebab|sushi|ramen|steak|grill|wine bar|cocktail|\bpub\b|brewery",
                        f"{c['name']} {c['description']}",
                        re.I,
                    )
                ]
            except ProviderError:
                found = []
        cafes[index] = found
        return found

    journey = prefs.get("journey") or {}
    details = plan.get("details", {})
    origin = prefs.get("origin", "")
    abroad = bool(journey.get("abroad", True))
    days = plan.get("days", [])
    for number, day in enumerate(days):
        dest, raw_stay, city, first_here = where[number]
        stay = stay_of(city, raw_stay)
        breakfast_spots = breakfast_near(city, stay)
        acts = day.get("activities", [])
        before, after, ready, cutoff = [], [], None, None
        if number == 0 and journey.get("arrive"):
            before, acts, ready = _arrival(acts, journey, stay, dest, details, origin)
        elif first_here and city > 0:
            prev_dest, prev_raw, prev_city, _ = where[number - 1]
            before, acts, ready = _intercity(
                acts, prev_dest, dest, stay_of(prev_city, prev_raw), stay
            )
        if number == len(days) - 1 and journey.get("depart"):
            after, acts, cutoff = _departure(acts, journey, stay, dest, details, origin, abroad)
            if ready is not None and cutoff < ready:
                after = []  # arriving and leaving the same day: keep only the arrival
        places = [p for p in (_point(a.get("place")) for a in acts) if p]
        if acts and not places:
            acts = [a for a in acts if _point(a.get("place"))]  # a lunch break with no visits
        planned = bool(places) or ready is not None
        if not planned:
            day["activities"] = before + after
            _number(day)
            continue
        # Breakfast close to the hotel, finished before leaving for the first stop.
        if acts and ready is None:
            first = acts[0]
            leave = _minute(first["start_time"]) - (first.get("travel_minutes_before") or 0)
            kept_breakfast = held.get((day["day_date"], "breakfast"))
            if kept_breakfast:
                entry, mode = kept_breakfast
                if mode == "place":
                    end = (leave - 10) // 5 * 5
                    entry["start_time"], entry["end_time"] = _clock(end - 50), _clock(end)
                if _minute(entry["end_time"]) <= leave - 10:
                    before.append(entry)  # otherwise the lock check explains the clash
            elif stay and breakfast_spots and leave >= 8 * 60 + 30:
                from .hours import not_closed

                end = (leave - 10) // 5 * 5
                # Only cafés not listed as closed at that hour on that day.
                spots = not_closed(breakfast_spots, day["day_date"], end - 50, end)
                if spots:
                    had = prefer.get((day["day_date"], "breakfast"))
                    spot = next((o for o in spots if o["name"] == had), spots[number % len(spots)])
                    before.append(
                        _entry(
                            "breakfast",
                            f"Breakfast at {spot['name']}",
                            end - 50,
                            end,
                            f"About {_walk(stay, spot)} min walk from {stay['name']} (estimate). "
                            + _named(spot, day["day_date"], end - 50, end),
                        )
                    )
        # Dinner near where the afternoon ends, then the way back.
        last_end = _minute(acts[-1]["end_time"]) if acts else ready
        anchor = places[-1] if places else stay
        evening = []
        dinner_ok = cutoff is None or cutoff >= LATEST_DINNER + 90 + 30
        kept_dinner = held.get((day["day_date"], "dinner"))
        if kept_dinner:
            entry, mode = kept_dinner
            if mode == "place":
                begin = max(
                    DINNER, _up5(last_end + max(30, (entry.get("travel_minutes_before") or 0) + 10))
                )
                entry["start_time"], entry["end_time"] = _clock(begin), _clock(begin + 90)
            needed = last_end + (entry.get("travel_minutes_before") or 0)
            if _minute(entry["start_time"]) >= needed and (
                cutoff is None or _minute(entry["end_time"]) + 30 <= cutoff
            ):
                evening.append(entry)
        elif anchor and dinner_ok and max(DINNER, _up5(last_end + 30)) <= LATEST_DINNER:
            try:
                options = meal_options(
                    anchor["latitude"], anchor["longitude"], client, interests, exclusion, rng
                )
            except ProviderError:
                options = []
            from .hours import not_closed

            options = [o for o in options if o["name"] not in used and o["_km"] <= 1.6]
            # Not a restaurant listed as closed for dinner that day.
            begin = max(DINNER, _up5(last_end + 30))
            options = not_closed(options, day["day_date"], begin, begin + 90)
            options = [o for o in options if o["_km"] <= 0.8] or options
            had = prefer.get((day["day_date"], "dinner"))
            options = sorted(options, key=lambda o: o["name"] != had)  # stable: keeps the order
            if options:
                pick = options[0]
                used.add(pick["name"])
                walk = _walk(anchor, pick)
                # Time to walk there, and a little time to rest after the last visit.
                start = max(DINNER, _up5(last_end + max(30, walk + 10)))
                others = ", ".join(o["name"] for o in options[1:3])
                evening.append(
                    _entry(
                        "dinner",
                        f"Dinner at {pick['name']}",
                        start,
                        start + 90,
                        f"About {walk} min walk from {anchor['name']} (estimate)."
                        + (f" Also nearby: {others}." if others else "")
                        + " "
                        + _named(pick, day["day_date"], start, start + 90),
                        travel=walk if walk <= LONG_WALK else None,
                    )
                )
                # A long gap before dinner is shown as free time, not left blank.
                free_from = _up5(last_end + 15)
                free_to = (start - walk - 15) // 5 * 5
                if places and free_to - free_from >= 120:
                    from .catalog_edits import rest

                    mains = sum(not rest(a) for a in acts if not is_frame(a))
                    room = mains < int(prefs.get("pace") or 3)
                    evening.insert(
                        0,
                        _entry(
                            "free",
                            "Free time: rest at the hotel or explore nearby",
                            free_from,
                            free_to,
                            "Nothing planned: a break before the evening. "
                            + (
                                "Write “Fill my free time” to add a place nearby."
                                if room
                                else "Your pace keeps this time free on purpose."
                            ),
                            cost={
                                "category": "activity",
                                "estimated_amount": "0.00",
                                "estimate_source": "Free time",
                            },
                        ),
                    )
                anchor = {**pick, "name": pick["name"]}
                # After dinner, a short walk to a listed place nearby, unless the traveller
                # wants quiet evenings or the day ends with a departure.
                dinner_end = _minute(evening[-1]["end_time"])
                quiet = QUIET_EVENINGS.search(f"{prefs.get('day_style', '')} {exclusion}")
                if stay and cutoff is None and not quiet and dinner_end <= EVENING_END - 60:
                    seen = used | {p["name"] for p in places}
                    spot, kind = _evening_spot(
                        anchor, day["day_date"], dinner_end, client, interests, exclusion, seen, rng
                    )
                    if spot:
                        used.add(spot["name"])
                        walk = _walk(anchor, spot)
                        begin = _up5(dinner_end + max(5, walk))
                        stay_for = 60 if kind == "bar" else 45
                        evening.append(
                            _entry(
                                "evening",
                                f"{'Drinks at' if kind == 'bar' else 'Evening walk to'} "
                                f"{spot['name']}",
                                begin,
                                min(begin + stay_for, EVENING_END),
                                f"About {walk} min walk from {pick['name']} (estimate). "
                                + _named(spot, day["day_date"], begin, begin + stay_for)
                                + " Optional: skip it for an early night.",
                                travel=walk,
                                cost=_evening_cost(kind, spot["name"]),
                            )
                        )
                        anchor = {**spot, "name": spot["name"]}
        if stay and cutoff is None and (places or evening):
            back = stay_leg(anchor, stay)
            how = "walk" if _walk(anchor, stay) <= LONG_WALK else "by taxi or public transport"
            leave_at = _minute(evening[-1]["end_time"]) if evening else last_end
            evening.append(
                _entry(
                    "return",
                    f"Back to {stay['name']}",
                    leave_at + 5,
                    leave_at + 5 + max(5, back),
                    f"About {back} min {how} from {anchor['name']} (estimate).",
                    cost={
                        "category": "local_travel",
                        "estimated_amount": "0.00" if how == "walk" else None,
                        "estimate_source": "Walking"
                        if how == "walk"
                        else "Taxi or public transport; fare to confirm",
                    },
                )
            )
        day["activities"] = before + acts + evening + after
        _number(day)
    return price_plan(plan)


def reframe(plan, client=None, prefer=None):
    """Rebuild the frame after an edit, from the trip's own written interests."""
    import httpx

    from .geography import USER_AGENT

    prefs = (plan.get("planning") or {}).get("preferences") or {}
    owned = client is None
    if owned:
        client = httpx.Client(headers={"User-Agent": USER_AGENT})
    try:
        from .hours import sight_hours

        plan = frame_days(
            plan,
            client,
            prefs.get("interests_text", ""),
            prefs.get("exclude", ""),
            prefer=prefer,
        )
        # A sight added by the edit gets its listed hours too (places seen before are cached).
        return sight_hours(plan, client)
    finally:
        if owned:
            client.close()


def _evening_cost(kind, name):
    """A square or an open-air viewpoint has no ticket; a tower or terrace bar may charge."""
    from .official_prices import NOT_PUBLIC

    if kind == "square" or (kind == "viewpoint" and not NOT_PUBLIC.search(name)):
        return {
            "category": "activity",
            "estimated_amount": "0.00",
            "estimate_source": "Free: a public place, no ticket needed",
        }
    return {
        "category": "food" if kind == "bar" else "activity",
        "estimated_amount": None,
        "estimate_source": "Fee, if any, to confirm" if kind == "viewpoint" else "Price to confirm",
    }


def around_edit(edit_fn):
    """Run an edit on the sightseeing core only, then put breakfast/dinner/return back."""

    def run(request, *args, **kwargs):
        original = request.plan
        if hasattr(request, "message"):
            # "Sushi for dinner" changes the meal itself, which the edit below never sees.
            from .edit_search import framed_meal_swap
            from .edits import ai_edit_ready

            swap = framed_meal_swap(request, kwargs.get("progress", lambda s: None))
            if swap:
                return {**swap, "mode": "ai" if ai_edit_ready() else "guided"}
        request = request.model_copy(update={"plan": unframe(original)})
        result = edit_fn(request, *args, **kwargs)
        framed = any(is_frame(a) for d in original.get("days", []) for a in d.get("activities", []))
        if isinstance(result, dict) and isinstance(result.get("plan"), dict):
            plan = result["plan"]
            # A plan made without meals and evening (the example, older trips) stays that
            # way: an edit never adds a dinner that the change preview did not show.
            if framed:
                # The changed day keeps its breakfast and dinner when they still fit, unless the
                # request is about that meal.
                prefer = meals_of(original)
                text = str(getattr(request, "message", "")).casefold()
                for kind, words in (
                    ("dinner", r"dinner|supper|evening meal|restaurant|eat|food|cheap"),
                    ("breakfast", r"breakfast|brunch|caf[eé]|coffee|morning|eat|food|cheap"),
                ):
                    if re.search(rf"\b(?:{words})", text):
                        prefer = {k: v for k, v in prefer.items() if k[1] != kind}
                plan = reframe(result["plan"], prefer=prefer)
                day_number = getattr(request, "day_number", None)
                if day_number and len(plan.get("days", [])) == len(original.get("days", [])):
                    # A day edit changes that day only: the others keep their meals exactly.
                    for n, day in enumerate(original["days"]):
                        if (
                            n != day_number - 1
                            and unframe({"days": [day]})["days"][0]["activities"]
                            == unframe({"days": [plan["days"][n]]})["days"][0]["activities"]
                        ):
                            plan["days"][n] = copy.deepcopy(day)
            if (plan.get("planning") or {}).get("method") in {"ai", "discovery"}:
                # A stop the edit added gets its real price too (most come from the cache).
                from .official_prices import apply as apply_official

                # Stops already in the trip keep their prices: a hotel change or a new start
                # time never changes what a sight costs (the server checks exactly that).
                had = {
                    a.get("activity_id")
                    for d in original.get("days", [])
                    for a in d.get("activities", [])
                }
                before = {
                    a.get("activity_id"): (copy.deepcopy(a.get("costs")), a.get("notes"))
                    for d in plan.get("days", [])
                    for a in d.get("activities", [])
                }
                # Meals and the way back are rebuilt with new ids; only a new sight needs a price.
                if any(
                    key not in had and not str(key).startswith(("frame-", "break-"))
                    for key in before
                ):
                    plan = apply_official(plan)
                for day in plan.get("days", []):
                    for activity in day.get("activities", []):
                        key = activity.get("activity_id")
                        if key in had and key in before:
                            activity["costs"], activity["notes"] = before[key]
            guard(original, plan)  # never drop, replace or move a locked activity
            result = {**result, "plan": plan}
        return result

    return run


# ----- Arrival and departure days, built from the times the traveller entered -----

LAND_BUFFER = 45  # passport control and bags, not shown as its own card
AIRPORT_EARLY = {True: 150, False: 90}  # abroad / same country


def _taxi(a, b, dest, currency):
    from .getting_there import road_km, taxi

    place = {"country_code": dest.get("country_code", "")}
    return taxi(place, place, road_km(a, b), currency)


def _airport(dest, code=""):
    """The airport the traveller named, or the main one for the city."""
    from .airports import airports_near

    found = airports_near(dest["latitude"], dest["longitude"], radius_km=150, limit=4)
    named = [a for a in found if a["code"] == code]
    same = [a for a in found if a.get("country_code") == dest.get("country_code")]
    return (named or same or found or [None])[0]


def _fare_text(ride):
    p = ride["price"]
    return f"Taxi fare about {p['currency']} {p['low']}–{p['high']} (estimate)."


def _fare(ride, label):
    price = ride["price"]
    return {
        "category": "local_travel",
        "estimated_amount": None,
        "estimate_source": f"{label}: about {price['currency']} {price['low']}–{price['high']} "
        "(estimate from distance and typical metered rates)",
    }


def _arrival(acts, journey, stay, dest, details, origin):
    """Day 1 starts when the traveller actually arrives. Returns (entries, kept core, ready)."""
    arrive = _minute(journey["arrive"])
    base = stay or {**dest, "name": "the city centre"}
    entries = []
    if journey.get("by") == "flight" and (port := _airport(dest, journey.get("airport", ""))):
        ride = _taxi(port, base, dest, details.get("currency_code", "USD"))
        land_end = arrive + LAND_BUFFER
        entries.append(
            _entry(
                "arrive",
                f"Land at {port['name']} ({port['code']})",
                arrive,
                land_end,
                f"Landing time as you entered it. About {LAND_BUFFER} min allowed for passport "
                "control and bags (estimate).",
            )
        )
        entries.append(
            _entry(
                "transfer",
                f"Taxi to {base['name']}",
                land_end,
                land_end + ride["minutes"],
                f"About {ride['minutes']} min by road (estimate, no live traffic). {_fare_text(ride)} "
                "Airport trains or buses may be cheaper; check before you land.",
                cost=_fare(ride, "Airport taxi"),
            )
        )
        ready = land_end + ride["minutes"]
    else:
        minutes = int(journey.get("minutes") or 0)
        entries.append(
            _entry(
                "arrive",
                f"Travel from {origin or 'home'}",
                max(0, arrive - minutes) if minutes else max(0, arrive - 15),
                arrive,
                "Arrival time as you entered it"
                + (f"; about {minutes} min on the way (estimate)." if minutes else "."),
                cost={
                    "category": "local_travel",
                    "estimated_amount": None,
                    "estimate_source": "Fare to confirm",
                },
            )
        )
        ready = arrive
    return _settle(entries, acts, ready, stay, base)


def _intercity(acts, prev, dest, prev_stay, stay):
    """The first day in a new city: check out, travel, check in, then that city's visits."""
    from .multi_city import leg_between

    by, minutes, how = leg_between(prev, dest)
    entries = []
    leave = 9 * 60 + 30
    if prev_stay:
        entries.append(
            _entry(
                "bags",
                f"Check out of {prev_stay['name']}",
                leave - 30,
                leave,
                "Confirm check-out time with the hotel; many keep bags for a few hours.",
                cost={
                    "category": "activity",
                    "estimated_amount": "0.00",
                    "estimate_source": "Included in your hotel stay",
                },
            )
        )
    city = dest.get("city_name") or "the next city"
    hours = f"{minutes // 60} h {minutes % 60:02d} min" if minutes % 60 else f"{minutes // 60} h"
    entries.append(
        _entry(
            "intercity",
            f"Fly to {city}" if by == "flight" else f"Train or coach to {city}",
            leave,
            leave + minutes,
            f"From {prev.get('city_name') or 'the last city'}: {how}. About {hours} door to door "
            "(estimate, not a timetable). Compare times and fares before you book; nothing is "
            "booked.",
            cost={
                "category": "local_travel",
                "estimated_amount": None,
                "estimate_source": "Fare to confirm",
            },
        )
    )
    base = stay or {**dest, "name": "the city centre"}
    return _settle(entries, acts, leave + minutes, stay, base)


def _settle(entries, acts, ready, stay, base):
    """Check in, then move the day's visits after it, while they still end by 18:30."""
    if stay:
        entries.append(
            _entry(
                "checkin",
                f"Check in at {stay['name']}",
                ready,
                ready + 30,
                "Rooms are often ready from mid-afternoon; if yours isn't, ask to leave your bags. "
                "Confirm check-in time with the hotel.",
                cost={
                    "category": "activity",
                    "estimated_amount": "0.00",
                    "estimate_source": "Included in your hotel stay",
                },
            )
        )
        ready += 30
    lunch = next((a for a in acts if re.match(r"lunch\b", a.get("title", ""), re.I)), None)
    if lunch and acts[0] is not lunch and 11 * 60 + 30 <= ready <= 14 * 60 + 30:
        # Arriving around midday: lunch first, then the visits one after another.
        kept, cursor, prev = [], ready + 5, base
        for a in [lunch] + [x for x in acts if x is not lunch]:
            place = _point(a.get("place"))
            travel = stay_leg(prev, place) if place else 0
            begin = _up5(cursor + travel + 5)
            end = begin + _minute(a["end_time"]) - _minute(a["start_time"])
            if end > 18 * 60 + 30:
                break
            a["start_time"], a["end_time"] = _clock(begin), _clock(end)
            a["travel_minutes_before"] = travel if place else a.get("travel_minutes_before")
            kept.append(a)
            cursor, prev = end, place or prev
        return entries, kept, ready
    # The day's visits move to after check-in, in the same order, while they still end by 18:30.
    kept, delta, seen_place = [], None, False
    for a in acts:
        place = _point(a.get("place"))
        if delta is None:
            travel = stay_leg(base, place) if place else 0
            delta = max(0, _up5(ready + travel + 10) - _minute(a["start_time"]))
        begin, end = _minute(a["start_time"]) + delta, _minute(a["end_time"]) + delta
        if end > 18 * 60 + 30:
            break
        a["start_time"], a["end_time"] = _clock(begin), _clock(end)
        if place and not seen_place:
            a["travel_minutes_before"] = stay_leg(base, place)
            seen_place = True
        kept.append(a)
    return entries, kept, ready


def _departure(acts, journey, stay, dest, details, origin, abroad):
    """The last day works backwards from the return. Returns (entries, kept core, last free minute)."""
    depart = _minute(journey["depart"])
    base = stay or {**dest, "name": "the city centre"}
    after = []
    if journey.get("by") == "flight" and (port := _airport(dest, journey.get("airport", ""))):
        ride = _taxi(base, port, dest, details.get("currency_code", "USD"))
        at_airport = depart - AIRPORT_EARLY[abroad]
        leave = at_airport - ride["minutes"]
        after.append(
            _entry(
                "transfer",
                f"Taxi to {port['name']} ({port['code']})",
                leave,
                at_airport,
                f"Leave {base['name']} by {_clock(leave)}. About {ride['minutes']} min by road "
                f"(estimate, no live traffic). {_fare_text(ride)}",
                cost=_fare(ride, "Airport taxi"),
            )
        )
        after.append(
            _entry(
                "airport",
                f"At the airport · flight at {_clock(depart)}",
                at_airport,
                depart,
                f"Arrive about {AIRPORT_EARLY[abroad] // 60} h"
                + (f" {AIRPORT_EARLY[abroad] % 60} min" if AIRPORT_EARLY[abroad] % 60 else "")
                + " before departure for check-in, bags and security. Departure time as you entered it.",
                cost={
                    "category": "local_travel",
                    "estimated_amount": None,
                    "estimate_source": "Your flight",
                },
            )
        )
    else:
        leave = depart
        minutes = int(journey.get("minutes") or 0)
        after.append(
            _entry(
                "leave",
                f"Travel home to {origin or 'home'}",
                depart,
                min(23 * 60 + 59, depart + max(15, minutes)),
                "Departure time as you entered it"
                + (f"; about {minutes} min on the way (estimate)." if minutes else "."),
                cost={
                    "category": "local_travel",
                    "estimated_amount": None,
                    "estimate_source": "Fare to confirm",
                },
            )
        )
    if stay:
        after.insert(
            0,
            _entry(
                "bags",
                f"Collect your bags at {stay['name']}",
                leave - 15,
                leave,
                "Most hotels keep bags after check-out; ask at reception.",
            ),
        )
        leave -= 15
    kept = []
    for a in acts:
        place = _point(a.get("place"))
        back = stay_leg(place, base) if place else 0
        if _minute(a["end_time"]) + back + 10 <= leave:
            kept.append(a)
        else:
            break
    return after, kept, leave


def set_journey(plan, journey, client=None):
    """Fit the first and last days to booked times. Returns the plan and what no longer fits."""
    before = unframe(plan)
    changed = copy.deepcopy(plan)
    prefs = changed.setdefault("planning", {}).setdefault("preferences", {})
    if journey.get("arrive") or journey.get("depart"):
        prefs["journey"] = journey
    else:
        prefs.pop("journey", None)
    changed = reframe(changed, client)
    # Only the first and last day depend on the times; the days between stay exactly as they were.
    for n in range(1, len(plan.get("days", [])) - 1):
        changed["days"][n] = copy.deepcopy(plan["days"][n])
    guard(plan, changed)
    kept = {a["activity_id"] for d in changed["days"] for a in d["activities"]}
    removed = [
        {"day": n + 1, "title": a["title"]}
        for n, d in enumerate(before["days"])
        for a in d["activities"]
        if a["activity_id"] not in kept
    ]
    return changed, removed
