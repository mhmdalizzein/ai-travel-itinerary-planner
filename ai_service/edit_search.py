"""Search real places for what a chat change asks for ("replace a stop with pizza").

The AI may only use supplied places, so a request for a kind of place the trip does not
already have would otherwise end in "name a restaurant". We look it up first: OpenStreetMap
through Nominatim, near the stops of the day being changed.
"""

import re
import statistics

import httpx

from .local_places import CATEGORIES, CUISINES, exclusion_terms, public, search_category
from .planner import normalized
from .providers import ProviderError

# Food words that mean "a place to eat", not a kind of sight.
_EAT = re.compile(r"\b(eat|eating|ate|food|lunch|dinner|meal|restaurant|restaurants|dine)\b")


def wanted(message):
    """(cuisines, categories) named in the request."""
    text = f" {normalized(message)} "
    cuisines = [c for c in CUISINES if re.search(rf"\b{re.escape(c)}", text)]
    cats = [
        c
        for c in CATEGORIES
        if any(re.search(rf"\b{re.escape(normalized(w))}\b", text) for w in c["words"])
    ]
    if cuisines:
        # "eating pizza" is about pizza, not any restaurant.
        cats = [c for c in cats if c["key"] != "restaurant"]
    return cuisines, cats[:2]


def _day_number(body):
    days = len(body.plan["days"])
    named = re.search(r"\bday\s*(\d{1,2})\b", normalized(body.message))
    if named and 1 <= int(named.group(1)) <= days:
        return int(named.group(1))
    return body.day_number


def _centre(body, day_number):
    def points(days):
        return [
            a["place"]
            for d in days
            for a in d["activities"]
            if a.get("place")
            and a["place"].get("latitude") is not None
            and not str(a["activity_id"]).startswith("frame-")
        ]

    found = points([body.plan["days"][day_number - 1]]) or points(body.plan["days"])
    if found:
        return (
            statistics.fmean(p["latitude"] for p in found),
            statistics.fmean(p["longitude"] for p in found),
        )
    from .catalog_edits import _day_destination

    dest = _day_destination(body)
    if dest.get("latitude") is None:
        return None
    return dest["latitude"], dest["longitude"]


def searched_places(body, progress=lambda s: None, client=None, limit=8):
    """Places matching the request near the changed day; [] when it names nothing to search."""
    cuisines, cats = wanted(body.message)
    if not cuisines and not cats:
        return [], []
    day_number = _day_number(body)
    centre = _centre(body, day_number)
    if not centre:
        return [], []
    lat, lon = centre
    restaurant = next(c for c in CATEGORIES if c["key"] == "restaurant")
    searches = [
        {
            **restaurant,
            "key": f"cuisine-{c}",
            "query": c,
            "kinds": {"amenity:restaurant", "amenity:fast_food", "amenity:cafe"},
        }
        for c in cuisines[:2]
    ] + cats
    terms = [s["query"] for s in searches]
    progress(f"Searching for {', '.join(terms)} near day {day_number}")
    own = client is None
    if own:
        from .geography import USER_AGENT

        client = httpx.Client(headers={"User-Agent": USER_AGENT})
    found = []
    try:
        for search in searches:
            try:
                found += search_category(search, lat, lon, client, body.message)
            except ProviderError:
                continue
        if cuisines and len(found) < 3:
            # Few places carry the cuisine in their name: also read restaurants' cuisine tags.
            try:
                found += [
                    p
                    for p in search_category(restaurant, lat, lon, client, body.message)
                    if any(c in normalized(p["description"]) for c in cuisines)
                ]
            except ProviderError:
                pass
    finally:
        if own:
            client.close()
    skip = [normalized(t) for t in exclusion_terms(_exclusion(body))]
    used = {
        normalized(a["place"]["name"])
        for d in body.plan["days"]
        for a in d["activities"]
        if a.get("place") and a["place"].get("name")
    }
    places, seen = [], set()
    for place in sorted(found, key=lambda p: p["_km"]):
        name = normalized(place["name"])
        if name in seen or name in used or place["_km"] > 1.5:
            continue
        if any(t in normalized(f"{place['name']} {place['description']}") for t in skip):
            continue
        seen.add(name)
        places.append({**public(place), "searched": True})
    return places[:limit], terms


def _exclusion(body):
    prefs = body.plan.get("planning", {}).get("preferences") or {}
    return prefs.get("exclude", "") if isinstance(prefs.get("exclude", ""), str) else ""


def _named_stop(message, activities):
    text = normalized(message)
    return any(
        a.get("place") and len(normalized(a["title"])) > 3 and normalized(a["title"]) in text
        for a in activities
    )


def _mins(value):
    return int(value[:2]) * 60 + int(value[3:5])


def meal_swap(body, progress=lambda s: None, client=None):
    """ "Eat pizza" changes lunch: the day's lunch moves to a real matching restaurant nearby.

    Sights stay. Used when the request names a cuisine but no particular stop to replace,
    and the day has an unlocked lunch. Returns a proposal, or None to let the editor decide.
    """
    import copy

    from .catalog_edits import comparison
    from .locks import locks_of
    from .planner import distance_km

    cuisines, _ = wanted(body.message)
    text = normalized(body.message)
    if not cuisines or re.search(r"\b(dinner|breakfast|add|another|extra)\b", text):
        return None
    day_number = _day_number(body)
    acts = body.plan["days"][day_number - 1]["activities"]
    if _named_stop(body.message, acts):
        return None
    locked = locks_of(body.plan)
    lunch = next(
        (
            n
            for n, a in enumerate(acts)
            if a.get("place") is None
            and "lunch" in a.get("title", "").lower()
            and a["activity_id"] not in locked
        ),
        None,
    )
    if lunch is None:
        return None
    near = next(
        (a["place"] for a in reversed(acts[:lunch]) if a.get("place")),
        None,
    ) or next((a["place"] for a in acts[lunch + 1 :] if a.get("place")), None)
    if not near or near.get("latitude") is None:
        return None
    found, _ = searched_places(body, progress, client)
    food = [p for p in found if p["tag"] == "Food"]
    # Not a place listed as closed at that time on that day.
    from .hours import not_closed

    act_now = acts[lunch]
    food = not_closed(
        food,
        body.plan["days"][day_number - 1]["day_date"],
        _mins(act_now.get("start_time", "12:00")),
        _mins(act_now.get("end_time", "13:00")),
    )
    if not food:
        return None
    pick = min(food, key=lambda p: distance_km(near, p))
    km = distance_km(near, pick)
    if km > 1.6:
        return None
    walk = max(1, round(km * 1.3 / 4.8 * 60))
    plan = copy.deepcopy(body.plan)
    act = plan["days"][day_number - 1]["activities"][lunch]
    early = act.get("start_time", "12:00") < "11:30"
    act["title"] = (
        f"Free time, then lunch at {pick['name']}" if early else f"Lunch at {pick['name']}"
    )[:120]
    act["notes"] = (
        f"{pick['description']}, about {walk} min walk from {near['name']} (estimate)."
        f" Found for your request. Listed on OpenStreetMap: {pick['source']}"
        ". No table is booked; check opening hours before you go."
    )[:1000]
    for cost in act.get("costs", []):
        if cost.get("category") == "food":
            cost["estimate_source"] = f"Lunch at {pick['name']}; price to confirm"[:100]
    before = body.plan["days"][day_number - 1]["activities"]
    return {
        "kind": "proposal",
        "plan": plan,
        "changes": comparison(before, plan["days"][day_number - 1]["activities"]),
        "day_number": day_number,
        "message": (
            f"Lunch on day {day_number} moves to {pick['name']} ({cuisines[0]}), about {walk} min"
            f" walk from {near['name']}. Your sights stay. Prices and hours need confirming."
        )[:300],
    }


def framed_meal_swap(body, progress=lambda s: None, client=None):
    """ "Sushi for dinner on day 2": that day's dinner (or breakfast) moves to a real matching
    place near where the day ends (or near the hotel). Runs on the plan with its meals, before
    the edit strips them. Sights, times and the other days stay. A proposal, or None.
    """
    import copy

    from .catalog_edits import comparison
    from .day_frame import FRAME, _point
    from .locks import locks_of
    from .planner import distance_km

    text = normalized(body.message)
    meal = re.search(r"\b(dinner|breakfast|supper)\b", text)
    cuisines, _ = wanted(body.message)
    if not meal or not cuisines:
        return None
    kind = "dinner" if meal.group(1) == "supper" else meal.group(1)
    day_number = _day_number(body)
    if not 1 <= day_number <= len(body.plan["days"]):
        return None
    acts = body.plan["days"][day_number - 1]["activities"]
    locked = locks_of(body.plan)
    at = next(
        (
            n
            for n, a in enumerate(acts)
            if str(a.get("activity_id", "")).startswith(f"{FRAME}{kind}-")
            and a["activity_id"] not in locked
        ),
        None,
    )
    if at is None:
        return None
    places = [a["place"] for a in acts if a.get("place") and a["place"].get("latitude") is not None]
    stay = (body.plan.get("planning") or {}).get("preferences", {}).get("stay")
    stay_point = _point(stay) if stay else None
    if stay_point:
        stay_point["name"] = re.sub(r"\s*★+$", "", stay.get("label", "your hotel")) or "your hotel"
    if kind == "dinner":
        near = next((a["place"] for a in reversed(acts[:at]) if a.get("place")), None)
        near = near or (places[-1] if places else stay_point)
    else:
        near = stay_point or (places[0] if places else None)
    if not near or near.get("latitude") is None:
        return None
    found, _ = searched_places(body, progress, client)
    food = [p for p in found if p["tag"] == "Food"]
    # Not a place listed as closed at that time on that day.
    from .hours import not_closed

    act_now = acts[at]
    food = not_closed(
        food,
        body.plan["days"][day_number - 1]["day_date"],
        _mins(act_now.get("start_time", "12:00")),
        _mins(act_now.get("end_time", "13:00")),
    )
    if not food:
        return None
    pick = min(food, key=lambda p: distance_km(near, p))
    km = distance_km(near, pick)
    if km > 1.6:
        return None
    walk = max(1, round(km * 1.3 / 4.8 * 60))
    plan = copy.deepcopy(body.plan)
    act = plan["days"][day_number - 1]["activities"][at]
    act["title"] = f"{kind.title()} at {pick['name']}"[:150]
    act["notes"] = (
        f"{pick['description']}, about {walk} min walk from {near['name']} (estimate)."
        f" Found for your request. Listed on OpenStreetMap: {pick['source']}"
        ". No table is booked; check opening hours before you go."
    )[:1000]
    if kind == "dinner" and act.get("travel_minutes_before") is not None:
        act["travel_minutes_before"] = walk
    for cost in act.get("costs", []):
        if cost.get("category") == "food":
            cost["estimate_source"] = f"{kind.title()} at {pick['name']}; price to confirm"[:100]
    return {
        "kind": "proposal",
        "plan": plan,
        "changes": comparison(acts, plan["days"][day_number - 1]["activities"]),
        "day_number": day_number,
        "message": (
            f"{kind.title()} on day {day_number} moves to {pick['name']} ({cuisines[0]}), about"
            f" {walk} min walk from {near['name']}. Your sights and times stay."
            " Prices and hours need confirming."
        )[:300],
    }


# "Make day 2 cheaper", "save money", "free things instead"; not "set the budget to 300".
_CHEAPER = re.compile(
    r"\b(cheaper|cheap|less expensive|lower cost|save money|spend less|free (?:places|things|"
    r"sights|stops|activities)|budget friendly|over (?:my |the )?budget)\b"
)


def cheaper_swap(body, progress=lambda s: None):
    """Swap the day's paid sights for free places nearby from the same real sources.

    At most two sights change; locked stops, meals and the day's frame stay. The saving is
    only what the estimates say. Returns a proposal, a clarification, or None.
    """
    from .catalog_edits import apply_catalog_edit, candidates, comparison, preferences, rest
    from .edits import EditIntent
    from .locks import locks_of
    from .planner import distance_km, excluded
    from .pricing import FREE, PAID, kind_of

    text = normalized(body.message)
    if not _CHEAPER.search(text) or re.search(r"\b(set|change|raise|increase)\b.*\bbudget\b", text):
        return None
    day_number = _day_number(body)
    acts = body.plan["days"][day_number - 1]["activities"]
    locked = locks_of(body.plan)

    def paid(a):
        if not a.get("place") or rest(a) or str(a["activity_id"]).startswith("frame-"):
            return False
        if a["activity_id"] in locked:
            return False
        amounts = [
            float(c["estimated_amount"])
            for c in a.get("costs", [])
            if c.get("category") == "activity" and c.get("estimated_amount") is not None
        ]
        return any(v > 0 for v in amounts) or (not amounts and kind_of(a) == "museum")

    targets = [a for a in acts if paid(a)][:2]
    if not targets:
        return {
            "kind": "clarification",
            "message": (
                f"Day {day_number} has no paid sights to swap: its stops are free or locked."
                " Meals are the main cost; ask for a cheaper lunch or dinner place instead."
            ),
        }
    progress("Looking for free places near your paid sights")
    prefs = preferences(body)
    used = {
        normalized(a["place"]["name"])
        for d in body.plan["days"]
        for a in d["activities"]
        if a.get("place")
    }

    def usually_free(p):
        # A source that says free, or a kind of place that usually is (a square, church,
        # park, viewpoint): the same rule as the price estimates, and labelled that way.
        # Only the name counts: a temple inside a paid site has a "free" sounding
        # description but needs that site's ticket.
        name = p["name"].lower()
        return p.get("free") or (bool(FREE.search(name)) and not PAID.search(name))

    free = [
        p
        for p in candidates(body)
        if usually_free(p)
        and p.get("tag") != "Food"
        and p.get("latitude") is not None
        and not excluded(p, prefs)
    ]
    pool = [p for p in free if normalized(p["name"]) not in used]
    current = body
    swaps = []
    for stop in targets:
        # Close by first; a slightly longer walk is better than no free option.
        near = [p for p in pool if distance_km(stop["place"], p) <= 1.5] or [
            p for p in pool if distance_km(stop["place"], p) <= 2.5
        ]
        if not near:
            continue
        pick = min(near, key=lambda p: distance_km(stop["place"], p))
        intent = EditIntent(
            action="replace_stop",
            activity_id=stop["activity_id"],
            value=pick["id"],
            explanation="Swap a paid sight for a free place nearby.",
        )
        step = current.model_copy(update={"day_number": day_number})
        try:
            result = apply_catalog_edit(step, intent)
        except ValueError:
            continue
        if result.get("kind") != "proposal":
            continue
        _keep_times(current.plan, result["plan"], day_number, stop)
        current = current.model_copy(update={"plan": result["plan"]})
        pool.remove(pick)
        cost = sum(
            float(c["estimated_amount"])
            for c in stop.get("costs", [])
            if c.get("category") == "activity" and c.get("estimated_amount") is not None
        )
        swaps.append((stop["title"], pick["name"], cost))
    if not swaps:
        already = free and not pool
        return {
            "kind": "clarification",
            "message": (
                f"The free places near day {day_number} are already in your trip."
                if already
                else f"I found no free places in the sources near the paid sights of day {day_number}."
            )
            + f" You can still remove a paid stop, for example “On day {day_number}, remove stop 2”.",
        }
    currency = body.plan["details"].get("currency_code", "")
    saving = sum(c for _, _, c in swaps)
    named = "; ".join(f"{old} → {new}" for old, new, _ in swaps)
    return {
        "kind": "proposal",
        "plan": current.plan,
        "changes": comparison(acts, current.plan["days"][day_number - 1]["activities"]),
        "day_number": day_number,
        "message": (
            f"Day {day_number}, cheaper: {named}. The new places are usually free to visit"
            + (f"; about {currency} {saving:.0f} less in estimated tickets." if saving else ".")
            + " Prices are estimates."
        )[:300],
    }


def _keep_times(before, after, day_number, stop):
    """The free place takes the old stop's slot; lunch and every other stop keep their times."""
    from .edits import clock, minute

    old = {a["activity_id"]: a for a in before["days"][day_number - 1]["activities"]}
    acts = after["days"][day_number - 1]["activities"]
    for a in acts:
        if a["activity_id"] in old:
            a["start_time"] = old[a["activity_id"]]["start_time"]
            a["end_time"] = old[a["activity_id"]]["end_time"]
        else:
            length = minute(a["end_time"]) - minute(a["start_time"])
            start = minute(stop["start_time"])
            a["start_time"] = stop["start_time"]
            a["end_time"] = clock(min(minute(stop["end_time"]), start + max(30, length)))
    acts.sort(key=lambda a: a["start_time"])
    for n, a in enumerate(acts, 1):
        a["sequence_no"] = n
