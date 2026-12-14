"""Worldwide source-backed preview. Source-listed places are not confirmed bookings."""

import re
from datetime import datetime, timezone
from urllib.parse import urlencode

import httpx

from .geography import USER_AGENT, resolve_city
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


def discover_places(destination, interests="", exclusion="", client=None):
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
            if (
                not isinstance(title, str)
                or not 1 <= len(title) <= 150
                or not isinstance(desc, str)
            ):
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
                distance_km(
                    {"latitude": lat, "longitude": lon}, {"latitude": plat, "longitude": plon}
                )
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
    except httpx.HTTPError as e:
        raise ProviderError(
            "Place discovery could not connect. Your existing trip and answers are unchanged."
        ) from e
    finally:
        if owned:
            client.close()


def build_discovery_preview(request):
    if any(
        w in request.preferences.exclude.lower()
        for w in ["tourist traps", "step-free", "wheelchair"]
    ):
        raise PlanningError(
            "These source pages cannot verify accessibility or what counts as a tourist trap. Describe specific places or categories to skip; access still needs venue confirmation."
        )
    places = discover_places(
        request.details.destination, request.preferences.interests_text, request.preferences.exclude
    )
    groups = geographic_groups(places, request.details.day_count)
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


def geographic_groups(places, day_count):
    # Farthest-first geographic seeds, followed by coordinate clustering. Nearby
    # sub-sites stay in one zone instead of spilling into repeated visits on later days.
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
    groups = []
    for n, zone in enumerate(zones):
        if not zone:
            continue
        zone.sort(key=lambda p: distance_km(p, centers[n]))
        groups.append({"name": f"Around {zone[0]['name']}"[:120], "places": zone})
    return groups
