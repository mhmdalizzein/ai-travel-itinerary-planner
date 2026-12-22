"""Airports with scheduled passenger service, from OurAirports (public domain)."""

from __future__ import annotations

import json
import math
import unicodedata
from functools import lru_cache
from pathlib import Path

from pydantic import Field

from .models import StrictModel

DATA = Path(__file__).with_name("data") / "airports.json"


class AirportSearch(StrictModel):
    query: str = Field(min_length=1, max_length=80)


class AirportsNear(StrictModel):
    destination_id: int | None = Field(default=None, ge=1)
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)


def _plain(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return " ".join("".join(c if c.isalnum() else " " for c in folded.lower()).split())


@lru_cache(maxsize=1)
def _airports() -> tuple[dict, ...]:
    rows = json.loads(DATA.read_text(encoding="utf-8"))["airports"]
    return tuple(
        {
            "code": code,
            "name": name,
            "city": city,
            "country_code": country,
            "latitude": lat,
            "longitude": lon,
            "size": size,
            "_city": _plain(city),
            "_name": _plain(name),
        }
        for code, name, city, country, lat, lon, size in rows
    )


def _public(airport: dict, **extra) -> dict:
    return {k: v for k, v in airport.items() if not k.startswith("_")} | extra


def _km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    rad = math.radians
    h = (
        math.sin(rad(lat2 - lat1) / 2) ** 2
        + math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.sin(rad(lon2 - lon1) / 2) ** 2
    )
    return 6371 * 2 * math.asin(math.sqrt(min(1.0, h)))


def search_airports(query: str, limit: int = 6) -> list[dict]:
    """Airports for a typed city, airport name or code; biggest and closest matches first."""
    text = _plain(query)[:80]
    if len(text) < 2:
        return []
    code = text.upper() if len(text) == 3 and text.isalpha() else ""
    from .geography import country_only

    country = country_only(query) if not code else None
    if country:
        # "Syria": the country's main airports, so a traveller who named a country still flies.
        return country_airports(country[0], limit)
    scored = []
    for airport in _airports():
        if code and airport["code"] == code:
            rank = 0
        elif airport["_city"] == text:
            rank = 1
        elif airport["_city"].startswith(text):
            rank = 2
        elif f" {text} " in f" {airport['_name']} ":
            rank = 3
        else:
            continue
        scored.append((rank, -airport["size"], airport["name"], airport))
    scored.sort(key=lambda item: item[:3])
    return [_public(item[3]) for item in scored[:limit]]


def airports_near(latitude: float, longitude: float, radius_km: float = 150, limit: int = 4):
    """The airports a traveller would realistically fly into, nearest first."""
    found = []
    for airport in _airports():
        distance = _km(latitude, longitude, airport["latitude"], airport["longitude"])
        if distance <= radius_km:
            found.append((distance, airport))
    if not found:
        return []
    # Prefer bigger airports: drop small fields when a larger one is within reach.
    best = max(a["size"] for _, a in found)
    found = [(d, a) for d, a in found if a["size"] >= min(best, 2)]
    found.sort(key=lambda item: (item[0] > 60, -item[1]["size"], item[0]))
    return [_public(a, distance_km=round(d)) for d, a in found[:limit]]


def country_airports(country_code: str, limit: int = 3):
    """A country's main airports, largest first, for a traveller who named only the country."""
    found = [a for a in _airports() if a["country_code"] == country_code]
    if not found:
        return []
    best = max(a["size"] for a in found)
    return [_public(a) for a in found if a["size"] == best][:limit]
