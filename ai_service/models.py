import json
import re
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CURRENCIES = {
    c["code"]: c["minor_units"]
    for c in json.loads(
        (Path(__file__).resolve().parents[1] / "database/currencies.json").read_text(
            encoding="utf-8"
        )
    )
}


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


InterestName = Literal["History", "Art", "Nature", "Food", "Walking", "Architecture"]
AvoidName = Literal["Museums", "Shopping", "Hills and stairs", "Busy landmarks"]


class Stay(StrictModel):
    """Where the traveller sleeps; each day's walk starts there."""

    label: str = Field(min_length=1, max_length=150)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    source_url: str = Field(default="", max_length=300)


class Journey(StrictModel):
    """Booked arrival and return times the traveller entered; empty when not booked yet."""

    arrive: str = Field(default="", pattern=r"^(?:(?:[01][0-9]|2[0-3]):[0-5][0-9])?$")
    depart: str = Field(default="", pattern=r"^(?:(?:[01][0-9]|2[0-3]):[0-5][0-9])?$")
    by: Literal["flight", "ground"] = "flight"
    airport: str = Field(default="", pattern=r"^(?:[A-Z]{3})?$")
    minutes: int = Field(default=0, ge=0, le=1440)
    abroad: bool = True


class Destination(StrictModel):
    destination_id: int = Field(strict=True, ge=1)
    city_name: str = Field(min_length=1, max_length=100)
    country_code: str = Field(pattern=r"^[A-Z]{2}$")
    timezone_name: str = Field(max_length=100)
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    country_name: str | None = Field(default=None, max_length=100)
    region: str | None = Field(default=None, max_length=100)
    geonames_id: int | None = Field(default=None, ge=1)
    source_url: str | None = Field(default=None, max_length=300)
    resolved_at: str | None = Field(default=None, max_length=50)

    @field_validator("timezone_name")
    @classmethod
    def valid_timezone(cls, value):
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as error:
            raise ValueError("Unknown destination time zone") from error
        return value


class CityStop(StrictModel):
    """A further city on a multi-city trip, after the trip's main destination."""

    destination: Destination
    days: int = Field(strict=True, ge=1, le=29)
    stay: Stay | None = None


class Preferences(StrictModel):
    focus: list[InterestName] = Field(min_length=1, max_length=6)
    pace: Literal[2, 3]
    start: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    walking: Literal["walk", "short"]
    avoid: list[AvoidName] = Field(max_length=4)
    exclude: str = Field(max_length=1000)
    interests_text: str = Field(default="", max_length=1000)
    day_style: str = Field(default="", max_length=1000)
    resolved_exclusions: list[str] = Field(default_factory=list, max_length=30)
    stay: Stay | None = None
    origin: str = Field(default="", max_length=150)
    journey: Journey | None = None
    # Locked activities: id -> "place" (keep it) or "time" (keep it and its time).
    locks: dict[str, Literal["place", "time"]] = Field(default_factory=dict, max_length=200)
    # Further cities, in order, each with its share of the days; the first city gets the rest.
    cities: list[CityStop] = Field(default_factory=list, max_length=3)

    @field_validator("locks", mode="before")
    @classmethod
    def empty_locks(cls, value):
        return {} if value == [] else value  # an empty PHP array arrives as []

    @model_validator(mode="after")
    def unique_choices(self):
        if len(set(self.focus)) != len(self.focus) or len(set(self.avoid)) != len(self.avoid):
            raise ValueError("Choose each preference once")
        if any(ord(c) < 32 and c not in "\n\t" for c in self.exclude):
            raise ValueError("Invalid exclusion text")
        if any(not term.strip() or len(term) > 100 for term in self.resolved_exclusions):
            raise ValueError("Invalid resolved exclusions")
        if any(not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,149}", k) for k in self.locks):
            raise ValueError("Invalid locked activity")
        return self


class Interest(StrictModel):
    interest_id: int = Field(strict=True, ge=1)
    name: InterestName


class Trip(StrictModel):
    destination: Destination
    start_date: date
    end_date: date
    day_count: int = Field(strict=True, ge=1, le=30)
    budget_amount: str = Field(pattern=r"^(?:0|[1-9][0-9]{0,7})\.[0-9]{2}$")
    currency_code: str = Field(pattern=r"^[A-Z]{3}$")
    interests: list[Interest] = Field(min_length=1, max_length=6)
    traveler_count: Literal[1] = 1

    @model_validator(mode="after")
    def consistent_trip(self):
        if (self.end_date - self.start_date).days + 1 != self.day_count:
            raise ValueError("Dates and day count must agree")
        if self.currency_code not in CURRENCIES:
            raise ValueError("Use a supported currency code")
        if CURRENCIES[self.currency_code] == 0 and Decimal(self.budget_amount) % 1:
            raise ValueError("This currency requires whole amounts")
        if len({i.interest_id for i in self.interests}) != len(self.interests):
            raise ValueError("Choose each interest once")
        return self


class PlanningRequest(StrictModel):
    details: Trip
    preferences: Preferences

    @model_validator(mode="after")
    def matching_interests(self):
        if set(self.preferences.focus) != {i.name for i in self.details.interests}:
            raise ValueError("Planning interests must match trip interests")
        stay = self.preferences.stay
        if stay:
            from .planner import destination_center, distance_km

            center = destination_center(self.details.destination.model_dump())
            if center is None or distance_km(stay.model_dump(), center) > 40:
                raise ValueError("The place you are staying must be near the destination")
        cities = self.preferences.cities
        if cities:
            if sum(c.days for c in cities) >= self.details.day_count:
                raise ValueError("Leave at least one day for the first city")
            ids = [self.details.destination.destination_id] + [
                c.destination.destination_id for c in cities
            ]
            if len(set(ids)) != len(ids):
                raise ValueError("Add each city once")
        return self
