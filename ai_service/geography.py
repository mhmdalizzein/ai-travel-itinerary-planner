"""Explicit city resolution through Open-Meteo/GeoNames, with no fixed city allowlist."""

import json
import math
import os
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
from pydantic import Field

from .models import StrictModel
from .providers import ProviderError, response_json

USER_AGENT = "ItineraryPlanner/1.0 (https://github.com/mhmdalizzein/ai-travel-itinerary-planner)"


class CityQuery(StrictModel):
    query: str = Field(min_length=2, max_length=150)


class StayCenter(StrictModel):
    destination_id: int | None = Field(default=None, ge=1)
    city_name: str = Field(min_length=1, max_length=100)
    country_code: str = Field(pattern=r"^[A-Z]{2}$")
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)


class StayQuery(StrictModel):
    query: str = Field(min_length=3, max_length=150)
    destination: StayCenter


def normalize_city_query(query):
    query = re.sub(
        r"^(?:i |we )?(?:want to go|want to travel|would like to go|am going|are going|traveling|travelling)(?: to)?\s+",
        "",
        query.strip(),
        flags=re.I,
    )
    countries = json.loads(
        (Path(__file__).resolve().parents[1] / "database/country-names.json").read_text(
            encoding="utf-8"
        )
    )
    names = {name.casefold(): name for name in countries.values()}
    names.update({"usa": "United States", "uk": "United Kingdom", "uae": "United Arab Emirates"})
    parts = [p.strip() for p in query.split(",") if p.strip()]
    if len(parts) == 2 and parts[0].casefold() in names:
        return f"{parts[1]}, {names[parts[0].casefold()]}"
    if "," not in query and not query.casefold().endswith(" city"):
        for lower, name in sorted(names.items(), key=lambda v: -len(v[0])):
            if query.casefold().startswith(lower + " "):
                return f"{query[len(lower) :].strip()}, {name}"
            if query.casefold().endswith(" " + lower):
                return f"{query[: -len(lower)].strip()}, {name}"
    return query


WITHDRAWN_COUNTRY_CODES = frozenset(
    {"AN", "BU", "CS", "DD", "DY", "FX", "HV", "NH", "RH", "SU", "TP", "UK", "VD", "YD", "YU", "ZR"}
)


class AmbiguousPlace(ValueError):
    """Several real places match; the traveller picks one of ``choices``."""

    def __init__(self, message, choices):
        super().__init__(message)
        self.choices = choices


def country_only(query):
    """The ISO code when the text names only a country ("syria", "Lebanon"), else None."""
    query = normalize_city_query(query)
    names = json.loads(
        (Path(__file__).resolve().parents[1] / "database/country-names.json").read_text(
            encoding="utf-8"
        )
    )
    codes = {n.casefold(): c for c, n in names.items() if c not in WITHDRAWN_COUNTRY_CODES}
    codes.update({c.casefold(): c for c in names})
    code = codes.get(query.strip().casefold())
    return (code, names.get(code, query.strip())) if code else None


def resolve_city(query, client=None):
    query = normalize_city_query(query)
    if len(query) < 2 or any(ord(c) < 32 for c in query):
        raise ValueError("Type the city or town you are visiting.")
    country_names = json.loads(
        (Path(__file__).resolve().parents[1] / "database/country-names.json").read_text(
            encoding="utf-8"
        )
    )
    # Names resolve to current ISO codes; withdrawn codes (FX, UK, SU…) share names
    # with current countries and must never replace them.
    country_codes = {
        name.casefold(): code
        for code, name in country_names.items()
        if code not in WITHDRAWN_COUNTRY_CODES
    }
    country_codes.update({code.casefold(): code for code in country_names})
    parts = [part.strip() for part in query.split(",") if part.strip()]
    if len(parts) == 1 and parts[0].casefold() in country_codes:
        country = country_names.get(country_codes[parts[0].casefold()], parts[0])
        raise ValueError(f"Which city in {country}? Type the city or town you are visiting.")
    country_code = country_codes.get(parts[-1].casefold()) if len(parts) > 1 else None
    # The API uses only one comma qualifier. Send the country separately so
    # city, region, country resolves the requested region within that country.
    lookup = ", ".join(parts[:-1]) if country_code else query
    params = {"name": lookup, "count": 10, "language": "en", "format": "json"}
    if country_code:
        params["countryCode"] = country_code
    owned = client is None
    if owned:
        client = httpx.Client(headers={"User-Agent": USER_AGENT})
    try:
        raw = response_json(
            client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params=params,
                timeout=4,
                follow_redirects=False,
            )
        )
        results = raw.get("results", [])
        if not isinstance(results, list) or len(results) > 10:
            raise ValueError("Invalid destination response")
        places = []
        for p in results:
            if not isinstance(p, dict) or not str(p.get("feature_code", "")).startswith("PPL"):
                continue
            if not isinstance(p.get("id"), int) or p["id"] < 1:
                continue
            name, country, zone = p.get("name"), p.get("country_code"), p.get("timezone")
            if (
                not isinstance(name, str)
                or not 1 <= len(name) <= 100
                or not isinstance(country, str)
                or not re.fullmatch(r"[A-Z]{2}", country)
            ):
                continue
            if country_code and country != country_code:
                continue
            ZoneInfo(zone)
            latitude, longitude = p.get("latitude"), p.get("longitude")
            if (
                not isinstance(latitude, (float, int))
                or not -90 <= latitude <= 90
                or not isinstance(longitude, (float, int))
                or not -180 <= longitude <= 180
            ):
                continue
            country_name = str(p.get("country", country))[:100]
            region = str(p.get("admin1", ""))[:100]
            places.append(
                {
                    "city_name": name,
                    "country_code": country,
                    "timezone_name": zone,
                    "latitude": latitude,
                    "longitude": longitude,
                    "country_name": country_name,
                    "region": region,
                    "geonames_id": p["id"],
                    "_population": p.get("population")
                    if isinstance(p.get("population"), int)
                    else 0,
                    "source_url": f"https://www.geonames.org/{p['id']}/",
                    "resolved_at": datetime.now(timezone.utc).isoformat(),
                }
            )
        if not places:
            raise ValueError("We couldn't find that place. Check the spelling or add the country.")
        # Never silently choose a different country for an ambiguous city.
        countries = {p["country_code"] for p in places}
        same_name = {
            p["region"]
            for p in places
            if p["city_name"].casefold() == places[0]["city_name"].casefold()
        }
        if len(countries) > 1 or len(same_name) > 1:
            # "Berlin" or "Paris" means the major city, not a village of the same name:
            # accept one clearly dominant city (100,000+ people, 10x any other match).
            matches = sorted(
                (
                    p
                    for p in places
                    if p["city_name"].casefold() == places[0]["city_name"].casefold()
                ),
                key=lambda p: p["_population"],
                reverse=True,
            )
            if matches[0]["_population"] >= 100_000 and all(
                p["_population"] * 10 < matches[0]["_population"] for p in matches[1:]
            ):
                places = [matches[0]]
                countries = {matches[0]["country_code"]}
                same_name = {matches[0]["region"]}
        if len(countries) > 1 or len(same_name) > 1:
            ranked = sorted(places, key=lambda p: p["_population"], reverse=True)
            choices = list(
                dict.fromkeys(
                    ", ".join(
                        part for part in (p["city_name"], p["region"], p["country_name"]) if part
                    )
                    for p in ranked
                )
            )[:5]
            raise AmbiguousPlace(
                f"There are several matches: {', '.join(choices)[:300]}. Pick the one you mean.",
                choices,
            )
        # Prefer the principal settlement; provider results are already relevance ordered.
        chosen = dict(places[0])
        chosen.pop("_population", None)
        return chosen
    except httpx.HTTPError as e:
        raise ProviderError(
            "Destination lookup could not connect. Your answers are still here; try again."
        ) from e
    except (KeyError, TypeError) as e:
        raise ProviderError(
            "The destination response could not be verified. Please try again."
        ) from e
    finally:
        if owned:
            client.close()


_nominatim_lock = threading.Lock()
_last_nominatim = 0.0


def _stay_fixture_client():
    """Browser tests answer address lookups from a file instead of the live service."""
    path = os.environ.get("STAY_SEARCH_FIXTURES")
    if not path:
        return None
    answers = json.loads(Path(path).read_text(encoding="utf-8"))

    def handler(request):
        return httpx.Response(200, json=answers.get(request.url.params["q"].lower(), []))

    return httpx.Client(transport=httpx.MockTransport(handler))


def resolve_stay(query, destination, client=None):
    """Find a hotel or address near the trip destination with OpenStreetMap Nominatim."""
    global _last_nominatim
    query = " ".join(str(query).split())
    if len(query) < 3 or len(query) > 150 or any(ord(c) < 32 for c in query):
        raise ValueError("Type the hotel name or street address.")
    lat, lon = destination["latitude"], destination["longitude"]
    params = {
        "q": query,
        "format": "jsonv2",
        "limit": 5,
        "viewbox": f"{lon - 0.3},{lat + 0.3},{lon + 0.3},{lat - 0.3}",
        "bounded": 1,
        "accept-language": "en",
    }
    if destination.get("country_code"):
        params["countrycodes"] = destination["country_code"].lower()
    owned = client is None
    if owned:
        client = _stay_fixture_client() or httpx.Client(headers={"User-Agent": USER_AGENT})
    try:
        # Nominatim's usage policy allows at most one request per second.
        with _nominatim_lock:
            pause = max(0, 1.05 - (time.monotonic() - _last_nominatim))
            if pause:
                time.sleep(pause)
            _last_nominatim = time.monotonic()
            try:
                response = client.get(
                    "https://nominatim.openstreetmap.org/search",
                    params=params,
                    timeout=6,
                    follow_redirects=False,
                )
            except httpx.HTTPError as error:
                raise ProviderError("The address lookup is unavailable. Try again.") from error
    finally:
        if owned:
            client.close()
    # Nominatim answers with a JSON list, so apply the shared checks by hand.
    if len(response.content) > 200_000 or response.status_code != 200:
        raise ProviderError("The address lookup is unavailable. Try again.")
    try:
        raw = response.json()
    except (ValueError, RecursionError) as error:
        raise ProviderError("The address lookup returned an unreadable answer.") from error
    if not isinstance(raw, list) or len(raw) > 5:
        raise ProviderError("The address lookup returned an unreadable answer. Try again.")
    found = []
    for item in raw:
        try:
            plat, plon = float(item["lat"]), float(item["lon"])
            label = ", ".join(
                part.strip() for part in str(item["display_name"]).split(",")[:3] if part.strip()
            )[:150]
            osm = f"https://www.openstreetmap.org/{item['osm_type']}/{int(item['osm_id'])}"
        except (KeyError, TypeError, ValueError):
            continue
        if not label or not -90 <= plat <= 90 or not -180 <= plon <= 180:
            continue
        if _km(lat, lon, plat, plon) > 40:
            continue
        found.append({"label": label, "latitude": plat, "longitude": plon, "source_url": osm[:300]})
    if not found:
        raise ValueError(
            f"We couldn't find that near {destination.get('city_name') or 'your destination'}. Try the hotel name with its street."
        )
    exact = [p for p in found if p["label"].casefold() == query.casefold()]
    if exact:
        return exact[0]
    distinct = [found[0]]
    for place in found[1:]:
        # The same venue is often mapped twice (building and business): merge those.
        if all(
            _km(place["latitude"], place["longitude"], d["latitude"], d["longitude"])
            > (0.5 if place["label"].split(",")[0] == d["label"].split(",")[0] else 0.15)
            and place["label"] != d["label"]
            for d in distinct
        ):
            distinct.append(place)
    if len(distinct) == 1:
        return found[0]
    raise AmbiguousPlace(
        "Several places match. Pick the one you mean.", [p["label"] for p in distinct]
    )


def _km(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    hav = (
        math.sin((b - a) / 2) ** 2
        + math.cos(a) * math.cos(b) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    )
    return 6371 * 2 * math.asin(math.sqrt(min(1, hav)))
