"""Worldwide source-backed preview. Source-listed places are not confirmed bookings."""

import json
import os
import random
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

import httpx

from .day_frame import frame_days
from .geography import USER_AGENT, resolve_city
from .hotels import add_hotel
from .local_places import add_meals, interest_places, public
from .planner import PlanningError, build_catalog_preview, distance_km, normalized
from .providers import ProviderError, response_json

# These classify source descriptions internally; they never restrict written interests.
PHYSICAL = {
    "History": (
        "palace",
        "castle",
        "fortress",
        "archaeolog",
        "historic",
        "monument",
        "cathedral",
        "church",
        "mosque",
        "synagogue",
        "abbey",
        "cemetery",
        "ruins",
    ),
    "Art": (
        "museum",
        "gallery",
        "theatre",
        "theater",
        "opera",
        "art centre",
        "art center",
        "sculpture",
    ),
    "Nature": (
        "garden",
        "park",
        "reserve",
        "beach",
        "waterfall",
        "mountain",
        "hill",
        "lake",
        "forest",
        "observatory",
    ),
    "Food": ("restaurant", "cafe", "café", "market", "winery", "brewery"),
    "Architecture": ("bridge", "tower", "basilica", "chapel", "madrasa", "building", "pavilion"),
    "Walking": (
        "neighbourhood",
        "neighborhood",
        "quarter",
        "square",
        "plaza",
        "street",
        "promenade",
        "stadium",
        "zoo",
        "aquarium",
    ),
}
SYNONYMS = {
    "History": (
        "history",
        "heritage",
        "historical",
        "medieval",
        "ancient",
        "culture",
        "cultural",
        "moorish",
        "islamic",
    ),
    "Art": ("art", "arts", "painting", "paintings", "galleries", "museums", "music"),
    "Nature": ("nature", "outdoors", "outdoor", "hiking", "parks", "gardens", "scenery"),
    "Food": ("food", "eating", "cuisine", "coffee", "cafes", "wine", "gastronomy"),
    "Architecture": ("architecture", "buildings", "photography", "sightseeing", "landmarks"),
    "Walking": (
        "walking",
        "explore",
        "exploring",
        "neighborhoods",
        "neighbourhoods",
        "local",
        "hidden",
        "sport",
        "football",
    ),
}

# Wikidata classes for places travellers visit, with the interest each belongs to.
WIKIDATA_TYPES = {
    "Q23413": "History",  # castle
    "Q57821": "History",  # fortification
    "Q16560": "History",  # palace
    "Q44613": "History",  # monastery
    "Q16970": "History",  # church building
    "Q2977": "History",  # cathedral
    "Q32815": "History",  # mosque
    "Q34627": "History",  # synagogue
    "Q44539": "History",  # temple
    "Q5393308": "History",  # Buddhist temple
    "Q845945": "History",  # Shinto shrine
    "Q842402": "History",  # Hindu temple
    "Q1081138": "History",  # historic site
    "Q179700": "History",  # statue
    "Q839954": "History",  # archaeological site
    "Q4989906": "History",  # monument
    "Q5003624": "History",  # memorial
    "Q33506": "Art",  # museum
    "Q207694": "Art",  # art museum
    "Q1007870": "Art",  # art gallery
    "Q24354": "Art",  # theatre building
    "Q153562": "Art",  # opera house
    "Q22698": "Nature",  # park
    "Q1107656": "Nature",  # garden
    "Q167346": "Nature",  # botanical garden
    "Q40080": "Nature",  # beach
    "Q6017969": "Nature",  # scenic viewpoint
    "Q43501": "Nature",  # zoo
    "Q2281788": "Nature",  # public aquarium
    "Q330284": "Food",  # marketplace
    "Q1192284": "Food",  # food market
    "Q174782": "Walking",  # square
    "Q12518": "Architecture",  # tower
    "Q12280": "Architecture",  # bridge
    "Q1440300": "Architecture",  # observation tower
    "Q570116": "Architecture",  # tourist attraction
}
SPARQL = """SELECT ?item ?itemLabel ?itemDescription ?lat ?lon ?links ?type WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?loc .
    bd:serviceParam wikibase:center "Point(%(lon)s %(lat)s)"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "%(radius)s" .
  }
  ?item wikibase:sitelinks ?links .
  FILTER(?links >= %(links)s)
  ?item wdt:P31 ?type .
  VALUES ?type { %(types)s }
  BIND(geof:latitude(?loc) AS ?lat) BIND(geof:longitude(?loc) AS ?lon)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} ORDER BY DESC(?links) LIMIT 120"""


_KNOWN = {}
# Well-known places change slowly; a city found once is kept on disk for 30 days.
CACHE_FILE = Path(
    os.environ.get("PLACE_CACHE_FILE")
    or Path(__file__).resolve().parents[1] / "backend/storage/places-cache.json"
)
CACHE_DAYS = 30


def _cache_key(key):
    return f"{key[0]:.2f},{key[1]:.2f}"


def _read_cache(key):
    try:
        entry = json.loads(CACHE_FILE.read_text(encoding="utf-8")).get(_cache_key(key))
        if not isinstance(entry, dict) or time.time() - entry.get("saved", 0) > CACHE_DAYS * 86400:
            return None
        places = entry.get("places")
        return places if isinstance(places, list) and places else None
    except (OSError, ValueError, AttributeError):
        return None


SEED_FILE = Path(__file__).resolve().parent / "data/places-seed.json"
_SEED = None


def _seeded(key):
    """Built-in well-known places for popular cities (from Wikidata, see the data file)."""
    global _SEED
    if _SEED is None:
        try:
            _SEED = json.loads(SEED_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _SEED = {}
    # Geocoders place a city's centre a few kilometres apart; the nearest entry within 8 km
    # is the same city.
    best, best_km = None, 8.0
    for coords, entry in _SEED.items():
        try:
            lat, lon = (float(v) for v in coords.split(","))
        except ValueError:
            continue
        km = distance_km(
            {"latitude": key[0], "longitude": key[1]}, {"latitude": lat, "longitude": lon}
        )
        if km <= best_km and isinstance(entry, dict) and isinstance(entry.get("places"), list):
            best, best_km = entry["places"], km
    if best:
        return best
    return None


def _write_cache(key, places):
    try:
        data = json.loads(CACHE_FILE.read_text(encoding="utf-8")) if CACHE_FILE.exists() else {}
        if not isinstance(data, dict):
            data = {}
        data[_cache_key(key)] = {"saved": time.time(), "places": places}
        if len(data) > 500:
            for old in sorted(data, key=lambda k: data[k].get("saved", 0))[: len(data) - 500]:
                data.pop(old)
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        temp = CACHE_FILE.with_suffix(".tmp")
        temp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        temp.replace(CACHE_FILE)
    except (OSError, ValueError, TypeError):
        pass  # The cache only saves time; planning works without it.


GONE = (
    "demolished",
    "defunct",
    "no longer exists",
    "no longer standing",
    "which stood",
    "that stood",
    "destroyed in",
    "until it was destroyed",
)


def _gone(description):
    """A place the description says is no longer there ("which stood", "destroyed in 1381")."""
    text = description.lower()
    if text.startswith(("former ", "destroyed ")):
        return True
    return any(w in text for w in GONE) and "rebuilt" not in text


def wikidata_places(lat, lon, client):
    """Well-known visitable places near the centre, most-documented first. [] when unavailable."""
    key = (round(lat, 2), round(lon, 2))
    if key in _KNOWN:
        return [dict(p, kinds=list(p["kinds"])) for p in _KNOWN[key]]
    saved = _read_cache(key) or _seeded(key)
    if saved:
        _KNOWN[key] = saved
        return [dict(p, kinds=list(p["kinds"])) for p in saved]
    rows = None
    # A busy centre (Istanbul, Rome) can be slow over 7 km; a tighter circle answers fast.
    for radius, links, wait in ((7, 10, 12), (4, 15, 12)):
        query = SPARQL % {
            "lat": f"{lat:.5f}",
            "lon": f"{lon:.5f}",
            "radius": radius,
            "links": links,
            "types": " ".join(f"wd:{q}" for q in WIKIDATA_TYPES),
        }
        try:
            raw = response_json(
                client.get(
                    "https://query.wikidata.org/sparql",
                    params={"query": query},
                    headers={"Accept": "application/sparql-results+json"},
                    timeout=wait,
                    follow_redirects=False,
                )
            )
            rows = raw["results"]["bindings"]
            break
        except httpx.TimeoutException:
            continue
        except (httpx.HTTPError, ProviderError, KeyError, TypeError, ValueError):
            return []
    if not isinstance(rows, list):
        return []
    found = {}
    for row in rows[:120]:
        try:
            qid = row["item"]["value"].rsplit("/", 1)[-1]
            name = row["itemLabel"]["value"]
            desc = row.get("itemDescription", {}).get("value", "")
            plat, plon = float(row["lat"]["value"]), float(row["lon"]["value"])
            links = int(row["links"]["value"])
            kind = WIKIDATA_TYPES.get(row["type"]["value"].rsplit("/", 1)[-1])
        except (KeyError, TypeError, ValueError):
            continue
        # An unlabelled item comes back as its bare ID; it is no use to a traveller.
        if (
            not re.fullmatch(r"Q\d+", qid)
            or re.fullmatch(r"Q\d+", name)
            or not 1 <= len(name) <= 150
            or not -90 <= plat <= 90
            or not -180 <= plon <= 180
            or kind is None
            # "Mosque and former church" is open today; "former palace" is not.
            or _gone(desc)
        ):
            continue
        if qid in found:
            found[qid]["kinds"].append(kind)
            continue
        found[qid] = {
            "qid": qid,
            "name": name,
            "description": desc[:500],
            "latitude": plat,
            "longitude": plon,
            "links": links,
            "kinds": [kind],
        }
    places = sorted(found.values(), key=lambda p: -p["links"])
    if places:
        _KNOWN[key] = places
        _write_cache(key, places)
        if len(_KNOWN) > 200:
            _KNOWN.pop(next(iter(_KNOWN)))
    return [dict(p, kinds=list(p["kinds"])) for p in places]


def requested_tags(text):
    terms = set(re.findall(r"[\w]+", normalized(text)))
    return [tag for tag, words in SYNONYMS.items() if terms.intersection(words)]


def written_exclusions(text):
    parts = re.split(r"[,;\n]|\b(?:and|or)\b", text, flags=re.I)
    return [
        re.sub(
            r"^(?:please |i |we )?(?:do not want|don't want|hate|avoid|skip|no)\s+",
            "",
            p.strip(),
            flags=re.I,
        )
        for p in parts
        if p.strip()
    ]


def discover_places(destination, interests="", exclusion="", client=None, rng=None):
    """Famous sights plus named local places for what the traveller wrote.

    Landmarks come from Wikidata/Wikipedia; restaurants, cafés, golf courses, beaches and
    anything else written come from OpenStreetMap. A suburb with no famous sights still gets
    a plan from its local places.
    """
    owned = client is None
    if owned:
        client = httpx.Client(headers={"User-Agent": USER_AGENT})
    try:
        if destination.latitude is None or destination.longitude is None:
            city = resolve_city(
                f"{destination.city_name}, {destination.country_name or destination.country_code}",
                client,
            )
            lat, lon = city["latitude"], city["longitude"]
        else:
            lat, lon = destination.latitude, destination.longitude
        outage = None
        try:
            landmarks = _landmarks(lat, lon, interests, exclusion, client)
        except PlanningError:
            landmarks = []
        except (ProviderError, httpx.HTTPError) as e:
            landmarks, outage = [], e
        rng = rng or random.Random()
        # Gentle variety: each sight moves a few places at most, so the most famous stay
        # near the top but two builds of the same city are not identical.
        landmarks = [
            p
            for _, p in sorted(
                ((n + rng.uniform(0, 4), p) for n, p in enumerate(landmarks)), key=lambda x: x[0]
            )
        ]
        local = interest_places(lat, lon, interests, exclusion, client, rng=rng)
        if len(landmarks) + len(local) < 8:
            # Few famous sights nearby (a suburb, a small town): parks, museums, viewpoints,
            # markets and cafés from the map fill the days instead of an error.
            seen = {p["id"] for p in local}
            local += [
                p
                for p in interest_places(
                    lat,
                    lon,
                    "parks, museums, viewpoints, markets, cafes, galleries",
                    exclusion,
                    client,
                    per_category=3,
                    rng=rng,
                )
                if p["id"] not in seen
            ]
        local = [public(p) for p in local]
        if not landmarks and not local and outage is not None:
            if isinstance(outage, ProviderError):
                raise outage
            raise ProviderError(
                "Place discovery could not connect. Your existing trip and answers are unchanged."
            ) from outage
        if not landmarks and not local:
            raise PlanningError(
                "The source search did not return suitable places for these interests and exclusions. Try a nearby city or describe a broader mix of interests; your answers are preserved."
            )
        if not interests.strip():
            return (landmarks + local)[:40]
        # What the traveller named comes first, one landmark and one local place in turn.
        merged = []
        for n in range(max(len(landmarks), len(local))):
            merged += [x[n] for x in (local, landmarks) if len(x) > n]
        return merged[:40]
    except httpx.HTTPError as e:
        raise ProviderError(
            "Place discovery could not connect. Your existing trip and answers are unchanged."
        ) from e
    finally:
        if owned:
            client.close()


def _landmarks(lat, lon, interests, exclusion, client):
    """Famous sights: Wikidata when it knows six or more, else Wikipedia's nearby articles."""
    known = wikidata_places(lat, lon, client)
    if len(known) >= 6:
        return _from_wikidata(known, lat, lon, interests, exclusion)
    raw = response_json(
        client.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "generator": "geosearch",
                "ggscoord": f"{lat}|{lon}",
                "ggsradius": 7000,
                "ggslimit": 60,
                "prop": "coordinates|description|info",
                "inprop": "url",
                "format": "json",
                "formatversion": 2,
            },
            timeout=5,
            follow_redirects=False,
        )
    )
    pages = raw.get("query", {}).get("pages", [])
    if not isinstance(pages, list) or len(pages) > 60:
        raise ProviderError("The place response could not be verified.")
    tags = requested_tags(interests)
    free_terms = [
        w
        for w in re.findall(r"[\w]+", normalized(interests))
        if len(w) > 3
        and w
        not in {
            "like",
            "love",
            "want",
            "would",
            "interested",
            "enjoy",
            "some",
            "with",
            "also",
            "visit",
            "visiting",
            "things",
            "places",
        }
    ]
    excluded = written_exclusions(exclusion)
    places = []
    for p in pages:
        if not isinstance(p, dict) or not isinstance(p.get("pageid"), int) or p["pageid"] < 1:
            continue
        title, desc = p.get("title"), p.get("description", "")
        if not isinstance(title, str) or not 1 <= len(title) <= 150 or not isinstance(desc, str):
            continue
        searchable = normalized(title + " " + desc)
        if any(
            w in searchable
            for w in [
                "massacre",
                "battle of",
                "siege of",
                "bombing",
                "election",
                "earthquake",
                "municipality",
                "railway station",
                "football club",
                "university",
                "school of",
            ]
        ):
            continue
        matched = [
            tag for tag, words in PHYSICAL.items() if any(word in searchable for word in words)
        ]
        if "History" in matched and any(
            w in searchable
            for w in [
                "palace",
                "castle",
                "fortress",
                "cathedral",
                "church",
                "mosque",
                "synagogue",
                "abbey",
            ]
        ):
            matched.append("Architecture")
        tag = next((tag for tag in matched if tag in tags), matched[0] if matched else None)
        if not tag:
            continue
        if interests and not (tag in tags or any(w in searchable for w in free_terms)):
            continue
        if any(normalized(term) in searchable for term in excluded if term):
            continue
        point = next(
            (
                c
                for c in p.get("coordinates", [])
                if isinstance(c, dict) and c.get("globe", "earth") == "earth"
            ),
            None,
        )
        if (
            not point
            or not isinstance(point.get("lat"), (float, int))
            or not isinstance(point.get("lon"), (float, int))
        ):
            continue
        plat, plon = point["lat"], point["lon"]
        if not -90 <= plat <= 90 or not -180 <= plon <= 180:
            continue
        if (
            distance_km({"latitude": lat, "longitude": lon}, {"latitude": plat, "longitude": plon})
            > 7
        ):
            continue
        avoidance = []
        if "museum" in searchable:
            avoidance.append("Museums")
        if "mall" in searchable or "shopping" in searchable:
            avoidance.append("Shopping")
        if "hill" in searchable or "mountain" in searchable:
            avoidance.append("Hills and stairs")
        places.append(
            {
                "id": f"wiki-en-{p['pageid']}",
                "name": title,
                "description": desc[:500],
                "latitude": plat,
                "longitude": plon,
                "tag": tag,
                "duration": 90
                if any(w in searchable for w in ["museum", "palace", "fortress", "castle"])
                else 60,
                "free": False,
                "source": "https://en.wikipedia.org/?" + urlencode({"curid": p["pageid"]}),
                "checked": datetime.now(timezone.utc).date().isoformat(),
                "openingHours": None,
                "avoidTags": avoidance,
            }
        )
    if not places:
        raise PlanningError(
            "The source search did not return suitable places for these interests and exclusions. Try a nearby city or describe a broader mix of interests; your answers are preserved."
        )
    return places


SKIP_UNLESS_ASKED = (
    "stadium",
    "sports venue",
    "sports club",
    "football club",
    "arena",
    "shopping",
    "mall",
    "bullring",
    "archive",
    "nightclub",
)


BIG_SITE = (
    "museum",
    "gallery",
    "palace",
    "castle",
    "fortress",
    "monastery",
    "archaeological",
    "amphitheatre",
    "amphitheater",
    "ruins",
    "zoo",
    "aquarium",
    "botanical",
)
QUICK_STOP = (
    "statue",
    "sculpture",
    "monument",
    "memorial",
    "triumphal arch",
    "arch of",
    "column",
    "obelisk",
    "fountain",
    "square",
    "piazza",
    "plaza",
    "bridge",
    "gate",
    "viewpoint",
    "pyramid",
)
WORSHIP = ("church", "basilica", "cathedral", "mosque", "temple", "shrine", "synagogue")


def visit_minutes(text, links=0):
    """A rough visit length: famous museums and sites take longer than a statue or a church.

    An estimate to plan the day around, not a measured time.
    """
    famous = links >= 100
    if any(w in text for w in BIG_SITE):
        return 120 if famous else 90
    if any(w in text for w in ("park", "garden", "beach", "market", "bazaar")):
        return 90
    if any(w in text for w in WORSHIP):
        return 60 if famous else 45
    if any(w in text for w in QUICK_STOP):
        return 30
    return 60


def _from_wikidata(known, lat, lon, interests, exclusion):
    tags = requested_tags(interests)
    terms = [w for w in re.findall(r"[\w]+", normalized(interests)) if len(w) > 3]
    excluded = [normalized(t) for t in written_exclusions(exclusion) if t]
    wanted, others = [], []
    museums = [k for k in known if "museum" in k["description"].lower()]
    for item in known:
        text = normalized(f"{item['name']} {item['description']}")
        if _gone(item["description"]):
            continue
        # A sculpture in a museum is seen inside that museum, not as a separate stop.
        if (
            any(w in text for w in ("statue", "sculpture"))
            and not any(w in terms for w in ("statue", "statues", "sculpture", "sculptures"))
            and (
                "museum" in text
                or "louvre" in text
                or any(distance_km(item, m) < 0.3 for m in museums if m is not item)
            )
        ):
            continue
        if any(t in text for t in excluded):
            continue
        if any(w in text for w in SKIP_UNLESS_ASKED) and not any(w in text for w in terms):
            continue
        if distance_km({"latitude": lat, "longitude": lon}, item) > 8:
            continue
        kinds = item["kinds"]
        if "History" in kinds and any(
            w in text for w in ("palace", "castle", "cathedral", "church", "monastery")
        ):
            kinds = [*kinds, "Architecture"]
        tag = next((k for k in kinds if k in tags), kinds[0])
        avoidance = []
        if "museum" in text or "Art" in kinds:
            avoidance.append("Museums")
        if any(w in text for w in ("hill", "castle", "viewpoint", "miradouro")):
            avoidance.append("Hills and stairs")
        place = {
            "id": f"wikidata-{item['qid']}",
            "name": item["name"],
            "description": item["description"],
            "latitude": item["latitude"],
            "longitude": item["longitude"],
            "tag": tag,
            "duration": visit_minutes(text, item.get("links", 0)),
            "free": False,
            "source": f"https://www.wikidata.org/wiki/{item['qid']}",
            "checked": datetime.now(timezone.utc).date().isoformat(),
            "openingHours": None,
            "avoidTags": avoidance,
        }
        matches = not interests or tag in tags or any(w in text for w in terms)
        # A plain square is a place to pass through, not the reason for a day out.
        if kinds == ["Walking"] and not any(w in text for w in terms):
            matches = False
        (wanted if matches else others).append(place)
    # What the traveller asked for comes first; well-known sights fill the remaining days.
    places = (wanted + others)[:40]
    if not places:
        raise PlanningError(
            "The source search did not return suitable places for these interests and exclusions. Try a nearby city or describe a broader mix of interests; your answers are preserved."
        )
    return places


def build_discovery_preview(request):
    if any(
        w in request.preferences.exclude.lower()
        for w in ["tourist traps", "step-free", "wheelchair"]
    ):
        raise PlanningError(
            "These source pages cannot verify accessibility or what counts as a tourist trap. Describe specific places or categories to skip; access still needs venue confirmation."
        )
    client = httpx.Client(headers={"User-Agent": USER_AGENT})
    try:
        from .multi_city import join, segments

        plans = [_discover_city(part, client) for part in segments(request)]
        return join(request, plans, client)
    finally:
        client.close()


def _discover_city(request, client):
    places = discover_places(
        request.details.destination,
        request.preferences.interests_text,
        request.preferences.exclude,
        client,
    )
    from .official_prices import keep_priced, local_currency

    places = keep_priced(
        places,
        request.details.day_count,
        client,
        local_currency(request.details.destination.country_code),
        named=request.preferences.interests_text,
    )
    plan = _preview_from(request, places)
    add_meals(plan, client, request.preferences.interests_text, request.preferences.exclude)
    add_hotel(plan, client)
    plan = frame_days(plan, client, request.preferences.interests_text, request.preferences.exclude)
    from .hours import sight_hours
    from .official_prices import apply as apply_official
    from .price_search import add_web_prices

    return apply_official(add_web_prices(sight_hours(plan, client), client), client)


def _preview_from(request, places):
    groups = geographic_groups(
        places, request.details.day_count, by_rank=not places[0]["id"].startswith("wiki-en-")
    )
    city = {"destinationId": request.details.destination.destination_id, "neighborhoods": groups}
    plan = build_catalog_preview(request, city=city, method="discovery")
    plan["title"] = f"Your {request.details.destination.city_name} trip"
    for day in plan["days"]:
        for a in day["activities"]:
            a["notes"] = (
                a["notes"]
                .replace(
                    "Catalog preview, not live AI.",
                    "Source-backed discovery preview, not AI generation. Opening hours and admission are unverified.",
                )
                .replace(
                    "Identity and coordinates checked", "Source page and coordinates retrieved"
                )
            )
    return plan


def geographic_groups(places, day_count, by_rank=False):
    # Farthest-first geographic seeds, followed by coordinate clustering. Nearby
    # sub-sites stay in one zone instead of spilling into repeated visits on later days.
    rank = {p["id"]: i for i, p in enumerate(places)}
    desired = min(day_count, len(places))
    centers = [places[0]]
    while len(centers) < desired:
        candidate = max(places, key=lambda p: min(distance_km(p, c) for c in centers))
        if min(distance_km(candidate, c) for c in centers) < 0.75:
            break
        centers.append(candidate)
    for _ in range(10):
        zones = [[] for _ in centers]
        for place in places:
            n = min(range(len(centers)), key=lambda i: distance_km(place, centers[i]))
            zones[n].append(place)
        updated = [
            {
                "latitude": sum(p["latitude"] for p in zone) / len(zone),
                "longitude": sum(p["longitude"] for p in zone) / len(zone),
            }
            if zone
            else centers[n]
            for n, zone in enumerate(zones)
        ]
        if all(distance_km(a, b) < 0.02 for a, b in zip(centers, updated)):
            centers = updated
            break
        centers = updated
    zones = [zone for zone in zones if zone]
    # A compact old town puts every sight in one zone and leaves the other days empty. Then
    # the biggest zone is halved along its longer side until each day has a zone (a zone
    # needs at least four places, so each half still makes a day).
    while len(zones) < desired:
        big = max(zones, key=len)
        if len(big) < 4:
            break
        lat_span = max(p["latitude"] for p in big) - min(p["latitude"] for p in big)
        lon_span = max(p["longitude"] for p in big) - min(p["longitude"] for p in big)
        axis = "latitude" if lat_span >= lon_span else "longitude"
        line = sorted(big, key=lambda p: p[axis])
        zones.remove(big)
        zones += [line[: len(line) // 2], line[len(line) // 2 :]]
    centers = [
        {
            "latitude": sum(p["latitude"] for p in zone) / len(zone),
            "longitude": sum(p["longitude"] for p in zone) / len(zone),
        }
        for zone in zones
    ]
    groups = []
    for n, zone in enumerate(zones):
        if by_rank:
            # Places arrive most-wanted first; each day leads with its best-known sight.
            zone.sort(key=lambda p: rank[p["id"]])
        else:
            zone.sort(key=lambda p: distance_km(p, centers[n]))
        groups.append({"name": f"Around {zone[0]['name']}"[:120], "places": zone})
    return groups
