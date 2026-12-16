"""Explicit city resolution through Open-Meteo/GeoNames, with no fixed city allowlist."""

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
from pydantic import Field

from .models import StrictModel
from .providers import ProviderError, response_json

USER_AGENT = "ItineraryCapstone/1.0 (https://github.com/mhmdalizzein/ai-travel-itinerary-planner)"


class CityQuery(StrictModel):
    query: str = Field(min_length=2, max_length=150)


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
