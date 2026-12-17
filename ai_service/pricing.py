"""Estimated prices for every stop, meal and ride that has none.

Nothing here is a quote. An estimate is the typical price for that kind of place in the
destination's price level (the same country table as the taxi estimates), converted to
the trip's currency. Every amount says it is an estimate and what it is based on. A real
price already in the plan is never replaced. Kinds we cannot judge are left "to confirm".
"""

import os
import re

from .getting_there import COUNTRY_TIER
from .hotels import TO_EUR

# Typical euros per person: (high, west, mid, low) price level.
PRICES = {
    "museum": (22, 16, 9, 4),
    "breakfast": (18, 10, 6, 4),
    "lunch": (35, 20, 12, 7),
    "dinner": (55, 32, 18, 10),
    "snack": (12, 7, 5, 3),
}
LEVELS = ("high", "west", "mid", "low")
LABELS = {
    "museum": "typical entry ticket",
    "breakfast": "typical café breakfast",
    "lunch": "typical lunch",
    "dinner": "typical dinner",
    "snack": "typical coffee, drink or dessert",
}

FREE = re.compile(
    r"\b(church|chiesa|basilica|cathedral|duomo|mosque|synagogue|chapel|park|parco|garden|"
    r"giardin\w*|jardin|square|piazza|plaza|place de|fountain|fontana|bridge|ponte|street|"
    r"via|walk|stroll|promenade|waterfront|beach|viewpoint|belvedere|steps|scalinata|"
    r"neighbou?rhood|quarter|district|market|mercato|souk|bazaar|monument|statue|memorial|"
    r"lake|river|riverside|harbou?r|port|corniche|trail|arch|arco|obelisk|column|gate)\b"
)
PAID = re.compile(
    r"\b(museum|museo|musée|museu|gallery|galleria|galerie|palace|palazzo|palais|castle|"
    r"castello|château|fortress|fort|citadel|archaeolog\w*|ruins|colosseum|colosseo|"
    r"amphitheat\w*|forum|baths|terme|catacomb\w*|tower|zoo|aquarium|observatory|"
    r"observation|villa|abbey|mausoleum|pantheon|exhibition|planetarium|palatine|palatino|"
    r"acropolis|temple)\b"
)
SNACK = re.compile(r"\b(gelat\w*|ice cream|dessert|bakery|pastry|coffee|café|cafe|bar|pub)\b")
MEAL = re.compile(r"^(?:free time, then )?(breakfast|lunch|dinner) at\b", re.I)


def enabled():
    return os.environ.get("PRICE_ESTIMATES", "1") != "0"


def level(country_code):
    return COUNTRY_TIER.get(country_code or "", "low")


def amount(kind, country_code, currency):
    """Typical price in the trip currency as "12.00", or None when it cannot be converted."""
    rate = TO_EUR.get(currency)
    if not rate:
        return None
    eur = PRICES[kind][LEVELS.index(level(country_code))]
    value = eur / rate
    step = 1 if value < 100 else 5 if value < 1000 else 50
    return f"{max(step, round(value / step) * step):.2f}"


def kind_of(activity):
    """What an entry costs like: museum, a meal, a snack, free, or None (cannot tell)."""
    title = activity.get("title", "")
    meal = MEAL.match(title)
    if meal:
        return meal.group(1).lower()
    text = f"{title} {activity.get('notes', '')[:300]}".lower()
    if activity.get("place") is None:
        if any(c.get("category") == "food" for c in activity.get("costs", [])):
            return "lunch" if "lunch" in text else None
        return None
    if re.search(r"\b(restaurant|pizzeria|trattoria|osteria|bistro|cuisine)\b", text):
        return "lunch"
    head = title.lower()
    if PAID.search(head):
        return "museum"
    if SNACK.search(head):
        return "snack"
    if FREE.search(head):
        return "free"
    if PAID.search(text):
        return "museum"
    if FREE.search(text):
        return "free"
    return None


def note(kind, where):
    """At most 100 characters: the database keeps no more."""
    text = f"Estimate: {LABELS[kind]} per person in {where}, not a quote"
    return text if len(text) <= 100 else f"Estimate: {LABELS[kind]} per person, not a quote"


def _taxi_range(source, currency):
    found = re.search(rf"{re.escape(currency)} (\d+)[–-](\d+)", source or "")
    return (found.group(1), found.group(2)) if found else ("?", "?")


def _taxi_mid(source, currency):
    found = re.search(rf"{re.escape(currency)} (\d+)[–-](\d+)", source or "")
    return f"{(int(found.group(1)) + int(found.group(2))) / 2:.2f}" if found else None


def price_plan(plan):
    """Fill missing amounts with labelled estimates. Returns the same plan."""
    if not enabled():
        return plan
    details = plan.get("details", {})
    currency = details.get("currency_code", "")
    dest = details.get("destination", {}) or {}
    code = dest.get("country_code", "")
    where = dest.get("country_name") or dest.get("city_name") or "this destination"
    for day in plan.get("days", []):
        for act in day.get("activities", []):
            kind = kind_of(act)
            for cost in act.get("costs", []):
                if cost.get("estimated_amount") is not None:
                    continue
                category = cost.get("category")
                if category == "local_travel":
                    mid = _taxi_mid(cost.get("estimate_source"), currency)
                    if mid:
                        cost["estimated_amount"] = mid
                        low, high = _taxi_range(cost["estimate_source"], currency)
                        cost["estimate_source"] = (
                            f"Estimate: middle of the taxi range {currency} {low}–{high}"
                        )[:100]
                    continue
                if kind == "free" and category == "activity":
                    cost["estimated_amount"] = "0.00"
                    cost["estimate_source"] = (
                        "Estimate: usually free to visit; tours and extras cost more"
                    )
                    continue
                if kind not in PRICES:
                    continue
                if category == "activity" and kind != "museum":
                    continue
                value = amount(kind, code, currency)
                if value is None:
                    continue
                cost["estimated_amount"] = value
                cost["estimate_source"] = note(kind, where)
            if (
                kind in {"lunch", "dinner", "breakfast", "snack"}
                and act.get("place") is not None
                and not any(c.get("category") == "food" for c in act.get("costs", []))
            ):
                # A café or restaurant stop: what you eat there, not an entry ticket.
                value = amount(kind, code, currency)
                for cost in act.get("costs", []):
                    if cost.get("category") == "activity" and cost.get("estimated_amount") in (
                        None,
                        "0.00",
                    ):
                        cost["category"] = "food"
                        if value:
                            cost["estimated_amount"] = value
                            cost["estimate_source"] = note(kind, where)
                        break
    return plan
