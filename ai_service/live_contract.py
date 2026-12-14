"""Transient provider evidence and independently validated AI output. No database writes."""

from datetime import date, datetime, timedelta, timezone
from typing import Literal

from pydantic import Field, field_validator, model_validator

from .models import AvoidName, InterestName, PlanningRequest, StrictModel
from .planner import distance_km, excluded


class Window(StrictModel):
    start: int = Field(strict=True, ge=0, le=1439)
    end: int = Field(strict=True, ge=1, le=1440)

    @model_validator(mode="after")
    def ordered(self):
        if self.end <= self.start:
            raise ValueError("Opening window must have positive duration")
        return self


class Venue(StrictModel):
    id: str = Field(min_length=1, max_length=150)
    name: str = Field(min_length=1, max_length=150)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    tag: InterestName
    avoid_tags: list[AvoidName] = Field(max_length=4)
    unverified_constraints: list[AvoidName] = Field(max_length=4)
    known_free: bool = False
    visit_minutes: int = Field(strict=True, ge=15, le=240)
    # A missing date is unknown; an explicit empty list means known closed that date.
    opening_windows: dict[date, list[Window]]
    hours_basis: Literal["regular", "date_specific", "unknown"]
    source_url: str = Field(pattern=r"^https://", max_length=2048)
    retrieved_at: datetime
    attributions: list[str] = Field(max_length=10)

    @field_validator("retrieved_at")
    @classmethod
    def aware_time(cls, value):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Source time needs a time zone")
        return value


class RouteLeg(StrictModel):
    origin_id: str = Field(min_length=1, max_length=150)
    destination_id: str = Field(min_length=1, max_length=150)
    minutes: int = Field(strict=True, ge=0, le=120)
    mode: Literal["WALK"]
    provider: Literal["google_routes", "osrm_foot"]
    checked_at: datetime

    @field_validator("checked_at")
    @classmethod
    def aware_time(cls, value):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Route time needs a time zone")
        return value


class Assignment(StrictModel):
    day_date: date
    area: str = Field(min_length=1, max_length=120)
    place_ids: list[str] = Field(max_length=3)


class Evidence(StrictModel):
    venues: list[Venue] = Field(min_length=1, max_length=60)
    days: list[Assignment] = Field(min_length=1, max_length=30)
    legs: list[RouteLeg] = Field(max_length=90)


class ProposedStop(StrictModel):
    kind: Literal["main", "break"]
    place_id: str | None
    start: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    explanation: str = Field(min_length=1, max_length=300)

    @model_validator(mode="after")
    def kind_matches_id(self):
        if (self.kind == "break") != (self.place_id is None):
            raise ValueError("A break has no invented venue")
        return self


class ProposedDay(StrictModel):
    day_date: date
    summary: str = Field(min_length=1, max_length=500)
    stops: list[ProposedStop] = Field(max_length=5)


class ProposedSchedule(StrictModel):
    days: list[ProposedDay] = Field(min_length=1, max_length=30)


class ScheduleError(ValueError):
    pass


def clock_minutes(value):
    hour, minute = value.split(":")
    return int(hour) * 60 + int(minute)


def validate_evidence(request: PlanningRequest, evidence: Evidence, now: datetime):
    """Validate the source/route envelope before paying for an LLM request."""
    venues = {place.id: place for place in evidence.venues}
    if len(venues) != len(evidence.venues):
        raise ScheduleError("Source place IDs must be unique")
    dates = [
        request.details.start_date + timedelta(days=i) for i in range(request.details.day_count)
    ]
    if [d.day_date for d in evidence.days] != dates:
        raise ScheduleError("Assignments must cover every trip date exactly once")
    seen = set()
    legs = {(leg.origin_id, leg.destination_id): leg for leg in evidence.legs}
    if len(legs) != len(evidence.legs):
        raise ScheduleError("Route pairs must be unique")
    max_age = timedelta(hours=24)
    for place in evidence.venues:
        age = now - place.retrieved_at
        if age > max_age or age < -timedelta(minutes=5):
            raise ScheduleError("Refresh stale or invalid place evidence")
    for leg in evidence.legs:
        age = now - leg.checked_at
        if age > max_age or age < -timedelta(minutes=5):
            raise ScheduleError("Refresh stale or invalid route evidence")
        if leg.origin_id not in venues or leg.destination_id not in venues:
            raise ScheduleError("Route refers to an unknown place")
    for day in evidence.days:
        if len(day.place_ids) > request.preferences.pace:
            raise ScheduleError("Too many main activities assigned")
        for place_id in day.place_ids:
            if place_id not in venues or place_id in seen:
                raise ScheduleError("Unknown or repeated assigned place")
            seen.add(place_id)
            place = venues[place_id]
            if request.details.budget_amount == "0.00" and not place.known_free:
                raise ScheduleError("Free admission must be confirmed for a zero-budget plan")
            if set(request.preferences.avoid) & set(place.unverified_constraints):
                raise ScheduleError("A requested exclusion needs additional source verification")
            if excluded(
                {"name": place.name, "tag": place.tag, "avoidTags": place.avoid_tags},
                request.preferences,
            ):
                raise ScheduleError("An assigned place violates exclusions")
            if day.day_date in place.opening_windows and not place.opening_windows[day.day_date]:
                raise ScheduleError("An assigned venue is closed that day")
        located = [venues[key] for key in day.place_ids]
        radius = 1 if request.preferences.walking == "short" else 2.5
        for a in located:
            for b in located:
                if distance_km(a.model_dump(), b.model_dump()) > radius:
                    raise ScheduleError("A daily group is not geographically compact")
        for a, b in zip(day.place_ids, day.place_ids[1:]):
            leg = legs.get((a, b))
            if leg is None:
                raise ScheduleError("A required directional walking route is missing")
            if leg.minutes > (20 if request.preferences.walking == "short" else 45):
                raise ScheduleError("A walking transfer exceeds the selected limit")
    return venues, legs


def validate_schedule(
    request: PlanningRequest, evidence: Evidence, proposal: ProposedSchedule, now=None
):
    now = now or datetime.now(timezone.utc)
    venues, legs = validate_evidence(request, evidence, now)
    if [d.day_date for d in proposal.days] != [d.day_date for d in evidence.days]:
        raise ScheduleError("Generated days do not match the trip")
    for day, assignment in zip(proposal.days, evidence.days):
        main = [s for s in day.stops if s.kind == "main"]
        if [s.place_id for s in main] != assignment.place_ids:
            raise ScheduleError("The model changed the assigned places or route order")
        if assignment.place_ids and not any(s.kind == "break" for s in day.stops):
            raise ScheduleError("A rest period is required")
        if not assignment.place_ids and day.stops:
            raise ScheduleError("An open day must not acquire invented filler")
        previous_end = None
        last_place = None
        for stop in day.stops:
            start = clock_minutes(stop.start)
            end = start + (venues[stop.place_id].visit_minutes if stop.place_id else 60)
            if start < clock_minutes(request.preferences.start) or end > 18 * 60 + 30:
                raise ScheduleError("Activity falls outside the requested day")
            if previous_end is not None and start < previous_end + 15:
                raise ScheduleError("Stops overlap or leave insufficient buffers")
            if stop.place_id:
                place = venues[stop.place_id]
                if last_place is not None:
                    leg = legs[(last_place, place.id)]
                    # A model cannot consume travel time inside an intervening lunch/rest stop.
                    if previous_end is not None and start < previous_end + 15 + leg.minutes:
                        raise ScheduleError("Insufficient time for the checked walking route")
                windows = place.opening_windows.get(day.day_date)
                if windows is not None and not any(
                    start >= w.start and end <= w.end for w in windows
                ):
                    raise ScheduleError("A visit violates supplied opening hours")
                last_place = place.id
            previous_end = end
    # Do not accept or generate model-written prices, venue names or durations.
    return proposal
