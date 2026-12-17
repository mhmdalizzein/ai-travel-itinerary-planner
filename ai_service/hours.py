"""Reading OpenStreetMap opening_hours for the common simple forms.

Understood: "24/7"; rules separated by ";" such as "Mo-Fr 09:00-18:00", "Sa,Su 10:00-14:00,
16:00-20:00", "Tu-Su 09:00-19:00; Mo off", "Mo-Su 08:00-02:00" (past midnight), and times
without days ("10:00-22:00" means every day). Anything else (public holidays, months, week
numbers, sunrise, comments...) gives None: unknown, never "closed". Later rules override
earlier ones for the days they name, as in the OSM specification.
"""

import re
from datetime import date

DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
_DAY = r"(?:Mo|Tu|We|Th|Fr|Sa|Su)"
_DAYS = rf"{_DAY}(?:-{_DAY})?(?:,{_DAY}(?:-{_DAY})?)*"
_TIME = r"(?:[01]?\d|2[0-4]):[0-5]\d"
_SPAN = rf"{_TIME}-{_TIME}\+?"
_RULE = re.compile(rf"^(?:(?P<days>{_DAYS})\s+)?(?P<times>{_SPAN}(?:\s*,\s*{_SPAN})*|off|closed)$")


def _minute(text):
    h, m = text.split(":")
    return int(h) * 60 + int(m)


def _days(text):
    if not text:
        return set(range(7))
    found = set()
    for part in text.split(","):
        a, _, b = part.partition("-")
        i, j = DAYS.index(a), DAYS.index(b or a)
        found.update(range(i, j + 1) if i <= j else [*range(i, 7), *range(0, j + 1)])
    return found


def weekly(spec):
    """{weekday 0-6: [(open, close) minutes]}, close may pass 1440; None if not understood."""
    if not isinstance(spec, str) or not spec.strip() or len(spec) > 200:
        return None
    spec = spec.strip()
    if spec == "24/7":
        return {d: [(0, 1440)] for d in range(7)}
    week = {}
    for raw in spec.split(";"):
        rule = raw.strip()
        if not rule:
            continue
        match = _RULE.match(rule)
        if not match:
            return None
        days = _days(match.group("days"))
        times = match.group("times")
        spans = []
        if times not in ("off", "closed"):
            for span in re.split(r"\s*,\s*", times):
                start, end = span.rstrip("+").split("-")
                a, b = _minute(start), _minute(end)
                spans.append((a, b if b > a else b + 1440))
        for d in days:
            week[d] = spans
    return week or None


def open_during(spec, day, start, end):
    """True if the listed hours cover start-end (minutes) on that date, False if the place
    is listed as closed for part of it, None if the hours are unknown or not understood."""
    week = weekly(spec)
    if week is None:
        return None
    if not isinstance(day, date):
        day = date.fromisoformat(str(day))
    # Days the hours do not mention are closed (OSM rule); late hours from the day before count.
    today = week.get(day.weekday(), [])
    yesterday = week.get((day.weekday() - 1) % 7) or []
    spans = list(today) + [(a - 1440, b - 1440) for a, b in yesterday if b > 1440]
    return any(a <= start and end <= b for a, b in spans)


def closed_note(spec, day, start, end):
    """A short warning for the stop's notes, or "" when open or unknown."""
    if open_during(spec, day, start, end) is not False:
        return ""
    weekday = date.fromisoformat(str(day)).strftime("%A")
    return f"May be closed at this time on {weekday}: OpenStreetMap lists the hours as {spec[:80]}. Check before you go."


def not_closed(options, day, start, end):
    """Drop places whose listed hours say they are closed then; unknown hours stay."""
    return [o for o in options if open_during(o.get("openingHours"), day, start, end) is not False]


def hours_phrase(option, day, start, end):
    """How the notes end: confirmed by the listed hours, or a reminder to check."""
    spec = option.get("openingHours")
    if open_during(spec, day, start, end):
        return f" {listed(spec)}"
    return " Check opening hours before you go."


def listed(spec):
    """True whatever the date: the hours as listed, to confirm."""
    return f"OpenStreetMap lists the hours as {spec[:80]}; confirm before you go."


# ----- Sights: their OpenStreetMap hours, matched exactly through the Wikidata id -----

_WIKIDATA = re.compile(r"wikidata-(Q\d{1,12})\b")
_cache = {}  # Q-id -> opening_hours text or None, kept for this process
MAX_LOOKUPS = 12


def sight_hours(plan, client):
    """Add each sight's listed OpenStreetMap hours to its notes: a warning when the visit
    falls outside them, a confirmation when inside. Each sight is searched by name next to
    its location (Nominatim, one request a second) and only a result carrying the same
    Wikidata id counts. Any failure leaves the plan as it was. Returns the plan."""
    import os

    from .local_places import _search
    from .providers import ProviderError

    if os.environ.get("SIGHT_HOURS", "1") == "0":
        return plan
    stops = []
    for day in plan.get("days", []):
        for act in day.get("activities", []):
            found = _WIKIDATA.search(str(act.get("activity_id", "")))
            place = act.get("place") or {}
            if found and place.get("latitude") is not None and place.get("name"):
                stops.append((day, act, found.group(1)))
    looked = 0
    for _, act, q in stops:
        if q in _cache or looked >= MAX_LOOKUPS:
            continue
        looked += 1
        place = act["place"]
        try:
            results = _search(place["name"], place["latitude"], place["longitude"], 0.01, client)
        except ProviderError:
            return plan  # the service is busy: no hours this time, nothing else changes
        match = next(
            (
                r["extratags"]
                for r in results
                if isinstance(r, dict)
                and isinstance(r.get("extratags"), dict)
                and r["extratags"].get("wikidata") == q
            ),
            {},
        )
        spec = match.get("opening_hours")
        _cache[q] = spec.strip()[:200] if isinstance(spec, str) and spec.strip() else None
    for day, act, q in stops:
        spec = _cache.get(q)
        if not spec or "OpenStreetMap lists" in act.get("notes", ""):
            continue
        # Only the plain hours: the itinerary checks them against the day and time it shows,
        # which stays right when the trip's dates or times change later.
        if weekly(spec) is None:
            continue
        act["notes"] = f"{listed(spec)}\n{act.get('notes', '')}"[:1000]
    return plan
