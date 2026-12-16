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
    dest = body.plan["details"]["destination"]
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
