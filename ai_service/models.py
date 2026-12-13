from datetime import date
from decimal import Decimal
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


InterestName = Literal["History", "Art", "Nature", "Food", "Walking", "Architecture"]
AvoidName = Literal["Museums", "Shopping", "Hills and stairs", "Busy landmarks"]


class Preferences(StrictModel):
    focus: list[InterestName] = Field(min_length=1, max_length=6)
    pace: Literal[2, 3]
    start: Literal["08:30", "09:30", "10:30"]
    walking: Literal["walk", "short"]
    avoid: list[AvoidName] = Field(max_length=4)
    exclude: str = Field(max_length=300)

    @model_validator(mode="after")
    def unique_choices(self):
        if len(set(self.focus)) != len(self.focus) or len(set(self.avoid)) != len(self.avoid):
            raise ValueError("Choose each preference once")
        if any(ord(c) < 32 and c not in "\n\t" for c in self.exclude):
            raise ValueError("Invalid exclusion text")
        return self


class Destination(StrictModel):
    destination_id: int = Field(strict=True, ge=1)
    city_name: str = Field(min_length=1, max_length=100)
    country_code: str = Field(pattern=r"^[A-Z]{2}$")
    timezone_name: str = Field(max_length=100)

    @field_validator("timezone_name")
    @classmethod
    def valid_timezone(cls, value):
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as error:
            raise ValueError("Unknown destination time zone") from error
        return value


class Interest(StrictModel):
    interest_id: int = Field(strict=True, ge=1)
    name: InterestName


class Trip(StrictModel):
    destination: Destination
    start_date: date
    end_date: date
    day_count: int = Field(strict=True, ge=1, le=30)
    budget_amount: str = Field(pattern=r"^(?:0|[1-9][0-9]{0,7})\.[0-9]{2}$")
    currency_code: Literal["EUR", "USD", "GBP", "JPY", "TRY", "LBP"]
    interests: list[Interest] = Field(min_length=1, max_length=6)
    traveler_count: Literal[1] = 1

    @model_validator(mode="after")
    def consistent_trip(self):
        if (self.end_date - self.start_date).days + 1 != self.day_count:
            raise ValueError("Dates and day count must agree")
        if self.currency_code == "JPY" and Decimal(self.budget_amount) % 1:
            raise ValueError("Japanese yen requires whole amounts")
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
        return self
