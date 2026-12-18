"""Named local places for any interest: restaurants, cafés, golf courses, beaches, spas...

Searches OpenStreetMap through Nominatim (free, one request a second). OpenStreetMap has
names, kinds, cuisines, websites and listed hours, but no star ratings: results are ranked
by how well documented a place is and how close it is, never described as "top rated".
"""

import random
import re
import time
from datetime import datetime, timezone

import httpx

from . import geography
from .planner import distance_km, normalized
from .providers import ProviderError

# words in the traveller's interests -> what to search for. `kinds` are OSM category:type
# pairs a result must have; `tag` is the app's interest tag; `minutes` a rough visit length.
CATEGORIES = [
    {
        "key": "restaurant",
        "label": "Restaurant",
        "words": (
            "restaurant",
            "restaurants",
            "food",
            "foodie",
            "eat",
            "eating",
            "dining",
            "dinner",
            "cuisine",
            "local dishes",
        ),
        "query": "restaurant",
        "kinds": {"amenity:restaurant"},
        "tag": "Food",
        "minutes": 75,
        "reach": 0.02,
        "meal": True,
    },
    {
        "key": "cafe",
        "label": "Café",
        "words": ("cafe", "cafes", "café", "cafés", "coffee", "brunch", "breakfast"),
        "query": "cafe",
        "kinds": {"amenity:cafe"},
        "tag": "Food",
        "minutes": 45,
        "reach": 0.02,
    },
    {
        "key": "dessert",
        "label": "Sweets",
        "words": (
            "dessert",
            "desserts",
            "sweets",
            "pastry",
            "pastries",
            "bakery",
            "baklava",
            "cake",
        ),
        "query": "pastry",
        "kinds": {"shop:pastry", "shop:bakery", "shop:confectionery", "amenity:cafe"},
        "tag": "Food",
        "minutes": 30,
        "reach": 0.03,
    },
    {
        "key": "icecream",
        "label": "Ice cream",
        "words": ("ice cream", "gelato"),
        "query": "ice cream",
        "kinds": {"amenity:ice_cream", "shop:ice_cream"},
        "tag": "Food",
        "minutes": 30,
        "reach": 0.03,
    },
    {
        "key": "bar",
        "label": "Bar",
        "words": ("bar", "bars", "pub", "pubs", "nightlife", "cocktail", "cocktails", "drinks"),
        "query": "bar",
        "kinds": {"amenity:bar", "amenity:pub"},
        "tag": "Food",
        "minutes": 90,
        "reach": 0.03,
    },
    {
        "key": "nightclub",
        "label": "Nightclub",
        "words": ("nightclub", "nightclubs", "clubbing", "party", "dancing"),
        "query": "nightclub",
        "kinds": {"amenity:nightclub"},
        "tag": "Walking",
        "minutes": 120,
        "reach": 0.05,
    },
    {
        "key": "winery",
        "label": "Winery",
        "words": ("wine", "winery", "wineries", "wine tasting", "vineyard"),
        "query": "winery",
        "kinds": {"craft:winery", "shop:wine", "tourism:wine_cellar"},
        "tag": "Food",
        "minutes": 120,
        "reach": 0.4,
    },
    {
        "key": "market",
        "label": "Market",
        "words": ("market", "markets", "souk", "souks", "bazaar", "bazaars"),
        "query": "marketplace",
        "kinds": {"amenity:marketplace"},
        "tag": "Food",
        "minutes": 75,
        "reach": 0.06,
    },
    {
        "key": "mall",
        "label": "Shopping centre",
        "words": ("shopping", "mall", "malls", "boutique", "boutiques", "shops"),
        "query": "mall",
        "kinds": {"shop:mall", "shop:department_store"},
        "tag": "Walking",
        "minutes": 90,
        "reach": 0.08,
        "avoid": "Shopping",
    },
    {
        "key": "golf",
        "label": "Golf course",
        "words": ("golf",),
        "query": "golf course",
        "kinds": {"leisure:golf_course"},
        "tag": "Nature",
        "minutes": 180,
        "reach": 0.4,
    },
    {
        "key": "beach",
        "label": "Beach",
        "words": ("beach", "beaches", "sea", "swim", "swimming", "sunbathing"),
        "query": "beach",
        "kinds": {"natural:beach", "leisure:beach_resort"},
        "tag": "Nature",
        "minutes": 150,
        "reach": 0.3,
    },
    {
        "key": "spa",
        "label": "Spa",
        "words": ("spa", "spas", "massage", "hammam", "wellness", "relaxing"),
        "query": "spa",
        "kinds": {"leisure:spa", "amenity:spa", "shop:massage", "amenity:public_bath"},
        "tag": "Walking",
        "minutes": 120,
        "reach": 0.06,
    },
    {
        "key": "gym",
        "label": "Gym",
        "words": ("gym", "fitness", "workout", "crossfit"),
        "query": "gym",
        "kinds": {"leisure:fitness_centre", "leisure:sports_centre"},
        "tag": "Walking",
        "minutes": 75,
        "reach": 0.04,
    },
    {
        "key": "park",
        "label": "Park",
        "words": ("park", "parks", "green", "picnic", "garden", "gardens"),
        "query": "park",
        "kinds": {"leisure:park", "leisure:garden"},
        "tag": "Nature",
        "minutes": 60,
        "reach": 0.05,
    },
    {
        "key": "hiking",
        "label": "Nature reserve",
        "words": ("hike", "hiking", "trail", "trails", "nature", "outdoors", "forest", "mountains"),
        "query": "nature reserve",
        "kinds": {
            "leisure:nature_reserve",
            "boundary:protected_area",
            "natural:peak",
            "natural:wood",
        },
        "tag": "Nature",
        "minutes": 180,
        "reach": 0.4,
    },
    {
        "key": "viewpoint",
        "label": "Viewpoint",
        "words": ("view", "views", "viewpoint", "sunset", "panorama", "photos", "photography"),
        "query": "viewpoint",
        "kinds": {"tourism:viewpoint"},
        "tag": "Nature",
        "minutes": 30,
        "reach": 0.1,
    },
    {
        "key": "museum",
        "label": "Museum",
        "words": ("museum", "museums"),
        "query": "museum",
        "kinds": {"tourism:museum"},
        "tag": "History",
        "minutes": 90,
        "reach": 0.08,
        "avoid": "Museums",
    },
    {
        "key": "gallery",
        "label": "Gallery",
        "words": ("art", "gallery", "galleries", "exhibition"),
        "query": "art gallery",
        "kinds": {"tourism:gallery", "shop:art"},
        "tag": "Art",
        "minutes": 60,
        "reach": 0.06,
    },
    {
        "key": "theatre",
        "label": "Theatre",
        "words": ("theatre", "theater", "show", "shows", "concert", "concerts", "music"),
        "query": "theatre",
        "kinds": {"amenity:theatre", "amenity:concert_hall", "amenity:arts_centre"},
        "tag": "Art",
        "minutes": 120,
        "reach": 0.08,
    },
    {
        "key": "cinema",
        "label": "Cinema",
        "words": ("cinema", "movie", "movies", "film"),
        "query": "cinema",
        "kinds": {"amenity:cinema"},
        "tag": "Art",
        "minutes": 150,
        "reach": 0.08,
    },
    {
        "key": "zoo",
        "label": "Zoo",
        "words": ("zoo", "animals", "wildlife"),
        "query": "zoo",
        "kinds": {"tourism:zoo"},
        "tag": "Nature",
        "minutes": 150,
        "reach": 0.3,
    },
    {
        "key": "aquarium",
        "label": "Aquarium",
        "words": ("aquarium",),
        "query": "aquarium",
        "kinds": {"tourism:aquarium"},
        "tag": "Nature",
        "minutes": 120,
        "reach": 0.3,
    },
    {
        "key": "themepark",
        "label": "Theme park",
        "words": ("theme park", "amusement", "rides", "kids", "children", "family"),
        "query": "theme park",
        "kinds": {"tourism:theme_park", "leisure:water_park"},
        "tag": "Walking",
        "minutes": 180,
        "reach": 0.4,
    },
    {
        "key": "bowling",
        "label": "Bowling",
        "words": ("bowling",),
        "query": "bowling",
        "kinds": {"leisure:bowling_alley"},
        "tag": "Walking",
        "minutes": 90,
        "reach": 0.1,
    },
    {
        "key": "diving",
        "label": "Dive centre",
        "words": ("diving", "scuba", "snorkelling", "snorkeling"),
        "query": "dive centre",
        "kinds": {"shop:scuba_diving", "leisure:sports_centre"},
        "tag": "Nature",
        "minutes": 180,
        "reach": 0.4,
    },
    {
        "key": "ski",
        "label": "Ski area",
        "words": ("ski", "skiing", "snowboard", "snowboarding", "snow"),
        "query": "ski resort",
        "kinds": {"landuse:winter_sports", "leisure:sports_centre", "tourism:resort"},
        "tag": "Nature",
        "minutes": 240,
        "reach": 0.8,
    },
    {
        "key": "climbing",
        "label": "Climbing",
        "words": ("climbing", "bouldering"),
        "query": "climbing",
        "kinds": {"leisure:sports_centre", "leisure:climbing", "sport:climbing"},
        "tag": "Nature",
        "minutes": 120,
        "reach": 0.2,
    },
]
# Cuisine words that steer which restaurant is chosen for lunch.
CUISINES = (
    "lebanese",
    "italian",
    "french",
    "japanese",
    "sushi",
    "chinese",
    "indian",
    "thai",
    "mexican",
    "greek",
    "turkish",
    "spanish",
    "seafood",
    "fish",
    "vegan",
    "vegetarian",
    "burger",
    "pizza",
    "steak",
    "korean",
    "vietnamese",
    "moroccan",
    "middle eastern",
    "mediterranean",
    "armenian",
    "portuguese",
    "american",
    "ramen",
    "kebab",
    "falafel",
)
# Free-text interests that name nothing in the table are searched as written ("paintball").
FILLER = {
    "and",
    "an",
    "the",
    "some",
    "with",
    "like",
    "love",
    "want",
    "would",
    "really",
    "also",
    "good",
    "great",
    "nice",
    "best",
    "local",
    "places",
    "place",
    "things",
    "visit",
    "visiting",
    "see",
    "seeing",
    "enjoy",
    "interested",
    "history",
    "historic",
    "culture",
    "architecture",
    "old",
    "town",
    "city",
    "churches",
    "church",
    "mosques",
    "temples",
    "ancient",
    "baroque",
    "relaxed",
    "quiet",
    "day",
    "days",
    "trip",
    "a",
    "of",
    "in",
    "to",
    "for",
    "i",
    "we",
    "my",
    "our",
    "lots",
}
OPEN_KINDS = {
    "amenity",
    "leisure",
    "tourism",
    "shop",
    "sport",
    "club",
    "craft",
    "natural",
    "historic",
}
_CACHE = {}


def wanted_categories(interests):
    text = f" {normalized(interests)} "
    found = []
    for cat in CATEGORIES:
        if any(re.search(rf"\b{re.escape(normalized(w))}\b", text) for w in cat["words"]):
            found.append(cat)
    return found


def free_phrases(interests):
    """Interests the table does not cover, searched as written: "paintball", "escape room"."""
    known = {normalized(w) for c in CATEGORIES for w in c["words"]} | set(CUISINES)
    phrases = []
    for part in re.split(r"[,;\n/]|\band\b|\bor\b|\bplus\b", normalized(interests)):
        words = [w for w in re.findall(r"[a-z][a-z'-]+", part) if w not in FILLER]
        phrase = " ".join(words).strip()
        if 3 <= len(phrase) <= 40 and phrase not in known and not set(words) & known:
            phrases.append(phrase)
    return list(dict.fromkeys(phrases))[:3]


def _search(query, lat, lon, reach, client):
    key = (query, round(lat, 3), round(lon, 3), reach)
    if key in _CACHE:
        return _CACHE[key]
    with geography._nominatim_lock:
        pause = max(0, 1.05 - (time.monotonic() - geography._last_nominatim))
        if pause:
            time.sleep(pause)
        geography._last_nominatim = time.monotonic()
        try:
            response = client.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": query,
                    "format": "jsonv2",
                    "viewbox": f"{lon - reach},{lat + reach},{lon + reach},{lat - reach}",
                    "bounded": 1,
                    "extratags": 1,
                    "namedetails": 1,
                    "limit": 40,
                    "accept-language": "en",
                },
                timeout=10,
                follow_redirects=False,
            )
            if response.status_code != 200 or len(response.content) > 2_000_000:
                raise ProviderError("Local place search is unavailable right now.")
            raw = response.json()
        except (httpx.HTTPError, ValueError) as e:
            raise ProviderError("Local place search is unavailable right now.") from e
    if not isinstance(raw, list):
        raise ProviderError("Local place search is unavailable right now.")
    _CACHE[key] = raw
    if len(_CACHE) > 500:
        _CACHE.pop(next(iter(_CACHE)))
    return raw


def _clean_name(item):
    names = item.get("namedetails") if isinstance(item.get("namedetails"), dict) else {}
    name = names.get("name:en") or item.get("name")
    if not isinstance(name, str):
        return None
    mixed = re.match(r"^([A-Za-z0-9À-ɏ&'’.,\- ]{4,}?)\s+[^\x00-ɏ]", name)
    if mixed:
        name = mixed.group(1).strip(" -,")
    name = re.sub(r"\s+", " ", name).strip()
    if name == name.lower() and re.search(r"[a-zà-ɏ]", name):
        # "wine lover bairro alto" also titles a whole day: show it as a name.
        name = " ".join(w[:1].upper() + w[1:] for w in name.split(" "))
    return name if 2 <= len(name) <= 120 else None


# Countries whose own names are mostly written in another script (English names, as the
# last part of Nominatim's English display name). Anywhere else a place whose only name has
# no Latin letter is unreadable for the traveller and usually mis-tagged.
NON_LATIN = {
    "Afghanistan", "Algeria", "Armenia", "Bahrain", "Bangladesh", "Belarus", "Bhutan",
    "Bosnia and Herzegovina", "Bulgaria", "Cambodia", "China", "Cyprus", "Egypt", "Eritrea",
    "Ethiopia", "Georgia", "Greece", "Hong Kong", "India", "Iran", "Iraq", "Israel", "Japan",
    "Jordan", "Kazakhstan", "Kuwait", "Kyrgyzstan", "Laos", "Lebanon", "Libya", "Macao",
    "Maldives", "Mauritania", "Mongolia", "Montenegro", "Morocco", "Myanmar", "Nepal",
    "North Korea", "North Macedonia", "Oman", "Pakistan", "Palestinian Territories", "Qatar",
    "Russia", "Saudi Arabia", "Serbia", "Singapore", "South Korea", "Sri Lanka", "Sudan",
    "Syria", "Taiwan", "Tajikistan", "Thailand", "Tunisia", "Ukraine", "United Arab Emirates",
    "Yemen",
}  # fmt: skip


def readable(name, display_name):
    country = display_name.rsplit(",", 1)[-1].strip() if isinstance(display_name, str) else ""
    return not country or country in NON_LATIN or bool(re.search(r"[A-Za-zÀ-ɏ]", name))


def _place(item, cat, anchor, interests):
    name = _clean_name(item)
    if name and not readable(name, item.get("display_name")):
        return None
    try:
        lat, lon = float(item["lat"]), float(item["lon"])
        osm_type, osm_id = str(item.get("osm_type", "node")), int(item.get("osm_id", 0))
    except (KeyError, TypeError, ValueError):
        return None
    if not name or osm_type not in {"node", "way", "relation"} or osm_id < 1:
        return None
    tags = item.get("extratags") if isinstance(item.get("extratags"), dict) else {}
    kind = f"{item.get('category')}:{item.get('type')}"
    if cat.get("kinds") and kind not in cat["kinds"]:
        return None
    if cat.get("open") and item.get("category") not in OPEN_KINDS:
        return None
    if normalized(name) in {
        normalized(cat["label"]),
        normalized(cat["query"]),
        "restaurant",
        "cafe",
    }:
        return None
    cuisine = tags.get("cuisine", "") if isinstance(tags.get("cuisine"), str) else ""
    cuisine = ", ".join(c.replace("_", " ") for c in cuisine.split(";")[:3] if c)
    area = ""
    address = item.get("display_name", "")
    if isinstance(address, str):
        parts = [
            p.strip() for p in address.split(",")[1:4] if p.strip() and not p.strip()[0].isdigit()
        ]
        latin = [p for p in parts if not re.search(r"[^\x00-\u024f’]", p)]
        area = latin[0] if latin else ""
    label = (
        cat["label"]
        if not cat.get("open")
        else str(item.get("type", "place")).replace("_", " ").title()
    )
    description = " · ".join(
        p
        for p in [label, f"{cuisine} cuisine" if cuisine else "", f"in {area}" if area else ""]
        if p
    )
    website = tags.get("website") or tags.get("contact:website") or ""
    website = (
        website
        if isinstance(website, str) and re.match(r"^https?://[^\s<>\"]{3,200}$", website)
        else ""
    )
    hours = tags.get("opening_hours") if isinstance(tags.get("opening_hours"), str) else None
    # How well documented the place is: a hint of how established it is, not a rating.
    score = (
        3 * bool(tags.get("wikidata"))
        + 2 * bool(tags.get("wikipedia"))
        + bool(website)
        + bool(hours)
        + 0.5 * bool(cuisine)
        + 0.5 * bool(tags.get("phone") or tags.get("contact:phone"))
        - 1.5 * bool(tags.get("brand"))  # a chain is less of a find than a local place
    )
    text = normalized(f"{name} {cuisine}")
    score += 2 * sum(c in text for c in CUISINES if c in normalized(interests))
    km = distance_km(anchor, {"latitude": lat, "longitude": lon})
    return {
        "id": f"osm-{osm_type[0]}{osm_id}",
        "name": name[:120],
        "description": description[:500],
        "latitude": lat,
        "longitude": lon,
        "tag": cat["tag"],
        "duration": cat["minutes"],
        "free": False,
        "source": f"https://www.openstreetmap.org/{osm_type}/{osm_id}",
        "checked": datetime.now(timezone.utc).date().isoformat(),
        "openingHours": hours[:200] if hours else None,
        "avoidTags": [cat["avoid"]] if cat.get("avoid") else [],
        "website": website,
        "category": cat["key"],
        "_score": score - 0.35 * km,
        "_km": km,
    }


def search_category(cat, lat, lon, client, interests="", rng=None):
    raw = _search(cat["query"], lat, lon, cat["reach"], client)
    anchor = {"latitude": lat, "longitude": lon}
    found, seen = [], set()
    for item in raw[:40]:
        if not isinstance(item, dict):
            continue
        place = _place(item, cat, anchor, interests)
        if place and normalized(place["name"]) not in seen:
            seen.add(normalized(place["name"]))
            found.append(place)
    rng = rng or random.Random()
    # A little randomness among similar places keeps every plan from looking the same.
    found.sort(key=lambda p: p["_score"] + rng.uniform(0, 1.2), reverse=True)
    return found


def interest_places(lat, lon, interests, exclusion="", client=None, per_category=4, rng=None):
    """Named places for what the traveller wrote. Meals (restaurants) are left to lunch."""
    from .discovery import written_exclusions

    excluded = [normalized(t) for t in written_exclusions(exclusion) if len(t) > 2]
    cats = [c for c in wanted_categories(interests) if not c.get("meal")]
    cats += [
        {
            "key": f"free-{p}",
            "label": p.title(),
            "query": p,
            "kinds": None,
            "open": True,
            "tag": "Walking",
            "minutes": 90,
            "reach": 0.1,
        }
        for p in free_phrases(interests)
    ]
    groups = []
    for cat in cats[:6]:
        if any(t in normalized(cat["label"]) or t in normalized(cat["query"]) for t in excluded):
            continue
        try:
            found = search_category(cat, lat, lon, client, interests, rng)
        except ProviderError:
            continue
        found = [
            p
            for p in found
            if not any(t in normalized(f"{p['name']} {p['description']}") for t in excluded)
        ]
        groups.append(found[:per_category])
    # One of each kind in turn, so "golf and cafés" gives both, not four cafés first.
    places = []
    for row in range(per_category):
        places += [g[row] for g in groups if len(g) > row]
    return places


def meal_options(lat, lon, client, interests="", exclusion="", rng=None):
    """Restaurants (and cafés if there are few) around a point, best first."""
    cat = next(c for c in CATEGORIES if c["key"] == "restaurant")
    found = search_category(cat, lat, lon, client, interests, rng)
    if len(found) < 5:
        cafe = next(c for c in CATEGORIES if c["key"] == "cafe")
        found += search_category(cafe, lat, lon, client, interests, rng)
    excluded = [normalized(t) for t in exclusion_terms(exclusion)]
    return [
        p
        for p in found
        if not any(t in normalized(f"{p['name']} {p['description']}") for t in excluded)
    ]


def exclusion_terms(exclusion):
    from .discovery import written_exclusions

    return [t for t in written_exclusions(exclusion) if len(t) > 2]


def public(place):
    return {
        k: v for k, v in place.items() if not k.startswith("_") and k not in {"website", "category"}
    }


def _clock_minutes(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{2}:\d{2}", value):
        return None
    return int(value[:2]) * 60 + int(value[3:])


def add_meals(plan, client, interests="", exclusion="", rng=None):
    """Turn each day's lunch break into "Lunch at <a named restaurant near the morning stop>".

    The break keeps place=None (it is not a sight); the restaurant is named in the title and
    notes with its OpenStreetMap link. Nothing is booked; hours still need checking.
    """
    rng = rng or random.Random()
    used = set()
    for day in plan.get("days", []):
        acts = day.get("activities", [])
        for n, act in enumerate(acts):
            if act.get("place") is not None or "lunch" not in act.get("title", "").lower():
                continue
            near = next(
                (
                    a["place"]
                    for a in reversed(acts[:n])
                    if a.get("place") and a["place"].get("latitude") is not None
                ),
                None,
            ) or next(
                (
                    a["place"]
                    for a in acts[n + 1 :]
                    if a.get("place") and a["place"].get("latitude") is not None
                ),
                None,
            )
            if not near:
                continue
            try:
                options = meal_options(
                    near["latitude"], near["longitude"], client, interests, exclusion, rng
                )
            except ProviderError:
                continue
            from .hours import hours_phrase, not_closed

            begin, finish = (
                _clock_minutes(act.get("start_time")),
                _clock_minutes(act.get("end_time")),
            )
            options = [o for o in options if o["name"] not in used and o["_km"] <= 1.6]
            # Never send anyone to a restaurant listed as closed at lunchtime.
            if begin is not None and finish is not None:
                options = not_closed(options, day.get("day_date"), max(begin, finish - 60), finish)
            # A good place a few minutes away beats a better-documented one across town.
            options = [o for o in options if o["_km"] <= 0.8] or options
            if not options:
                continue
            pick = options[0]
            used.add(pick["name"])
            walk = max(1, round(pick["_km"] * 1.3 / 4.8 * 60))
            others = ", ".join(o["name"] for o in options[1:3])
            early = act.get("start_time", "12:00") < "11:30"
            act["title"] = (
                f"Free time, then lunch at {pick['name']}" if early else f"Lunch at {pick['name']}"
            )[:120]
            act["notes"] = (
                f"{pick['description']}, about {walk} min walk from {near['name']} (estimate)."
                + (f" Also nearby: {others}." if others else "")
                + f" Listed on OpenStreetMap: {pick['source']}"
                + (f" · {pick['website']}" if pick.get("website") else "")
                + ". No table is booked."
                + (
                    hours_phrase(pick, day.get("day_date"), max(begin, finish - 60), finish)
                    if begin is not None and finish is not None
                    else " Check opening hours before you go."
                )
            )[:1000]
            for cost in act.get("costs", []):
                if cost.get("category") == "food":
                    cost["estimate_source"] = f"Lunch at {pick['name']}; price to confirm"[:100]
    return plan
