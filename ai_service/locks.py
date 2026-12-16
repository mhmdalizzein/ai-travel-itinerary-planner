"""Locked activities: kept through every change.

A lock lives in planning.preferences.locks as {activity_id: "place" | "time"}:
  place  keep this experience; its time may change
  time   keep the experience and its exact time
Every edit, hotel change and booked-times change is checked after it is built. A change that
would remove, replace or (for "time") move a locked activity is refused with the reason, so
nothing locked is ever dropped silently.
"""


class LockConflict(ValueError):
    pass


def locks_of(plan):
    prefs = (plan.get("planning") or {}).get("preferences") or {}
    locks = prefs.get("locks") or {}
    return {k: v for k, v in locks.items() if v in ("place", "time")}


def _index(plan):
    return {
        a["activity_id"]: (n, a)
        for n, d in enumerate(plan.get("days", []))
        for a in d.get("activities", [])
    }


def conflicts(before, after):
    """Plain-language reasons why `after` breaks a lock that holds in `before`."""
    locks = locks_of(before)
    if not locks:
        return []
    old, new = _index(before), _index(after)
    problems = []
    for activity_id, mode in locks.items():
        if activity_id not in old:
            continue  # a stale lock on something already gone
        day, was = old[activity_id]
        if activity_id not in new:
            problems.append(f"remove {was['title']} (day {day + 1})")
            continue
        new_day, now = new[activity_id]
        same_place = (was.get("place") or {}).get("name") == (now.get("place") or {}).get(
            "name"
        ) and was["title"] == now["title"]
        if not same_place:
            problems.append(f"replace {was['title']} (day {day + 1})")
        elif new_day != day:
            problems.append(f"move {was['title']} to another day")
        elif mode == "time" and (
            was["start_time"] != now["start_time"] or was["end_time"] != now["end_time"]
        ):
            problems.append(f"move {was['title']} from {was['start_time']} to {now['start_time']}")
    return problems


def guard(before, after):
    """Raise a clear explanation when a change would break a lock."""
    problems = conflicts(before, after)
    if problems:
        raise LockConflict(
            "This change would "
            + "; ".join(problems)
            + ", which you locked. Unlock it first, or ask for a change that keeps it."
        )


def keep_known(plan):
    """Drop locks whose activity no longer exists (for example after a rebuild)."""
    locks = locks_of(plan)
    ids = set(_index(plan))
    prefs = (plan.get("planning") or {}).get("preferences")
    if prefs is not None and "locks" in prefs:
        prefs["locks"] = {k: v for k, v in locks.items() if k in ids}
    return plan
