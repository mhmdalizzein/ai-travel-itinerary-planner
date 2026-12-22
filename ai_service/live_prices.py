"""Real flight fares and hotel prices for the trip's dates, from Google Flights and Google
Hotels through SerpApi (free plan: 250 searches a month, no card).

Nothing is booked or bought: the traveller sees the price, the airline and times, and a link to
the same search on Google. Every search is kept for a day, so reopening a trip costs nothing.
With no key, an empty allowance or any error, the plan keeps the plain search links.
"""

import datetime
import json
import os
import re
import threading
from pathlib import Path

import httpx

URL = "https://serpapi.com/search.json"
KEEP_HOURS = 24
_lock = threading.Lock()


def key():
    return os.environ.get("SERPAPI_API_KEY", "").strip()


def enabled():
    return bool(key()) and os.environ.get("LIVE_PRICES", "1") != "0"


def cache_file():
    return Path(
        os.environ.get("LIVE_PRICE_CACHE_FILE")
        or Path(__file__).resolve().parents[1] / "backend/storage/live-prices.json"
    )


def _load():
    try:
        return json.loads(cache_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save(cache):
    try:
        cache_file().parent.mkdir(parents=True, exist_ok=True)
        cache_file().write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass


def _now():
    return datetime.datetime.now(datetime.timezone.utc)


# Automatic prices (itinerary, hotel list) stop here so a few searches stay for questions
# the traveller asks in the chat.
RESERVE = 10
_left = {"at": None, "value": None}


def searches_left(client=None):
    """Searches left on the free plan, from SerpApi's account page (which costs none), checked
    at most hourly; None when it can't be read."""
    if not enabled():
        return None
    at = _left["at"]
    if at and _now() - at < datetime.timedelta(hours=1):
        return _left["value"]
    owned = client is None
    if owned:
        client = httpx.Client()
    try:
        data = client.get(
            "https://serpapi.com/account.json", params={"api_key": key()}, timeout=10
        ).json()
        value = int(data.get("total_searches_left", data.get("plan_searches_left")))
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        value = None
    finally:
        if owned:
            client.close()
    _left.update(at=_now(), value=value)
    return value


def used_up(asked=False, client=None):
    """True when this month's free searches are spent (or only the reserve is left)."""
    left = searches_left(client)
    return left is not None and left <= (0 if asked else RESERVE)


def _search(params, client=None, asked=False):
    """SerpApi's answer for these parameters, from the day's cache when possible; None on failure.

    asked: the traveller asked for this in the chat, so the reserve may be used.
    """
    if not enabled():
        return None
    name = json.dumps(params, sort_keys=True)
    with _lock:
        cache = _load()
    hit = cache.get(name)
    if hit:
        try:
            age = _now() - datetime.datetime.fromisoformat(hit["at"])
            if age < datetime.timedelta(hours=KEEP_HOURS):
                return hit["data"]
        except (KeyError, TypeError, ValueError):
            pass
    if used_up(asked, client):
        return None
    owned = client is None
    if owned:
        client = httpx.Client()
    try:
        response = client.get(URL, params={**params, "api_key": key()}, timeout=25)
        data = response.json()
    except (httpx.HTTPError, ValueError):
        return None
    finally:
        if owned:
            client.close()
    if (
        isinstance(data, dict)
        and "hasn't returned any results" in str(data.get("error", ""))
        and params.get("engine") == "google_flights"
    ):
        # Google Flights has nothing for this route and these dates: an answer, not a failure.
        data = {"best_flights": [], "other_flights": []}
    elif response.status_code != 200 or not isinstance(data, dict) or data.get("error"):
        # Out of searches or a refused key: the links still work.
        return None
    if _left["value"] is not None:
        _left["value"] -= 1
    with _lock:
        cache = _load()
        cache[name] = {"at": _now().isoformat(), "data": data}
        # Old searches are dropped so the file stays small.
        cutoff = _now() - datetime.timedelta(hours=KEEP_HOURS)

        def recent(entry):
            try:
                return datetime.datetime.fromisoformat(entry["at"]) >= cutoff
            except (KeyError, TypeError, ValueError):
                return False

        cache = {k: v for k, v in cache.items() if isinstance(v, dict) and recent(v)}
        _save(cache)
    return data


def _future(day):
    try:
        return datetime.date.fromisoformat(day) > datetime.date.today()
    except (TypeError, ValueError):
        return False


def _clock(value):
    """ "2027-04-12 16:05" -> "16:05"."""
    found = re.search(r"(\d{1,2}:\d{2})$", str(value or ""))
    return found.group(1) if found else ""


def _offer(raw, currency):
    try:
        legs = raw["flights"]
        price = float(raw["price"])
    except (KeyError, TypeError, ValueError):
        return None
    if not legs or price <= 0:
        return None
    airlines = list(
        dict.fromkeys(str(leg.get("airline", "")) for leg in legs if leg.get("airline"))
    )
    first, last = legs[0], legs[-1]
    return {
        "price": f"{price:.2f}",
        "currency": currency,
        "airlines": airlines[:3],
        "stops": len(legs) - 1,
        "via": [str(s.get("id", "")) for s in raw.get("layovers", []) if s.get("id")][:3],
        "minutes": int(raw.get("total_duration") or 0),
        "depart": _clock(first.get("departure_airport", {}).get("time")),
        "arrive": _clock(last.get("arrival_airport", {}).get("time")),
        "arrive_day": str(last.get("arrival_airport", {}).get("time", ""))[:10],
        "from": str(first.get("departure_airport", {}).get("id", "")),
        "to": str(last.get("arrival_airport", {}).get("id", "")),
        "flights": [str(leg.get("flight_number", "")) for leg in legs if leg.get("flight_number")][
            :4
        ],
    }


def flight_offers(froms, tos, start, end="", currency="USD", client=None, asked=False):
    """Every real fare Google Flights lists for these airports and dates, cheapest first, or None.

    froms/tos: airport codes, nearest first. A round trip when end is given.
    """
    if not froms or not tos or not _future(start) or currency not in {"USD"}:
        return None
    params = {
        "engine": "google_flights",
        "departure_id": ",".join(froms[:2]),
        "arrival_id": ",".join(tos[:2]),
        "outbound_date": start,
        "currency": currency,
        "hl": "en",
        "gl": "us",
        "type": "1" if end else "2",
    }
    if end:
        params["return_date"] = end
    data = _search(params, client, asked)
    if not data:
        return None
    raw = (data.get("best_flights") or []) + (data.get("other_flights") or [])
    offers = [o for o in (_offer(r, currency) for r in raw) if o]
    if not offers:
        return None
    offers.sort(key=lambda o: (float(o["price"]), o["stops"], o["minutes"]))
    return {
        "offers": offers,
        "round_trip": bool(end),
        "link": str(data.get("search_metadata", {}).get("google_flights_url", "")),
        "checked": _now().date().isoformat(),
        "source": "Google Flights",
    }


def fastest(offers):
    return min(offers, key=lambda o: (o["minutes"] or 10**6, float(o["price"])))


def flight_fares(froms, tos, start, end="", currency="USD", client=None):
    """The cheapest, the fastest and the next cheapest real fares, or None."""
    found = flight_offers(froms, tos, start, end, currency, client)
    if not found:
        return None
    offers = found["offers"]
    cheapest, quickest = offers[0], fastest(offers)
    shown = (
        [cheapest]
        + ([quickest] if quickest is not cheapest else [])
        + [o for o in offers if o is not cheapest and o is not quickest]
    )
    return {**found, "offers": shown[:3]}


def _words(text):
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2} - {"hotel", "the"}


def _metres(a, b):
    import math

    try:
        lat1, lon1 = math.radians(float(a[0])), math.radians(float(a[1]))
        lat2, lon2 = math.radians(float(b["latitude"])), math.radians(float(b["longitude"]))
    except (KeyError, TypeError, ValueError):
        return None
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 12_742_000 * math.asin(math.sqrt(h))


def hotel_price(name, city, check_in, check_out, currency="USD", client=None, near=None):
    """The real price of this hotel for these nights on Google Hotels, or None.

    near: the hotel's (latitude, longitude); Google's answer must sit within a few hundred metres.
    """
    if not name or not _future(check_in) or currency != "USD":
        return None
    try:
        nights = (
            datetime.date.fromisoformat(check_out) - datetime.date.fromisoformat(check_in)
        ).days
    except (TypeError, ValueError):
        return None
    if nights < 1:
        return None
    data = _search(
        {
            "engine": "google_hotels",
            "q": f"{name}, {city}",
            "check_in_date": check_in,
            "check_out_date": check_out,
            "adults": "1",
            "currency": currency,
            "hl": "en",
            "gl": "us",
        },
        client,
    )
    if not data:
        return None
    want = _words(name)

    def same(item):
        far = _metres(near, item.get("gps_coordinates") or {}) if near else None
        if far is not None:
            # Right next door, or close by with a shared name word: two hotels can stand
            # a street apart, and their prices must never be swapped.
            named = bool(want & (_words(str(item.get("name", ""))) - _words(city)))
            return far <= 60 or (far <= 400 and named)
        return bool(want) and want <= _words(str(item.get("name", ""))) | _words(city)

    candidates = [data] if data.get("type") == "hotel" else data.get("properties") or []
    # Only this hotel's own price: a list of other hotels nearby gives none.
    found = next((item for item in candidates if isinstance(item, dict) and same(item)), None)
    if not found:
        return None
    try:
        night = float(found["rate_per_night"]["extracted_lowest"])
        total = float(found.get("total_rate", {}).get("extracted_lowest") or night * nights)
    except (KeyError, TypeError, ValueError):
        return None
    if night <= 0:
        return None
    return {
        "per_night": f"{night:.2f}",
        "total": f"{total:.2f}",
        "nights": nights,
        "currency": currency,
        "name": str(name)[:120],
        "link": str(data.get("search_metadata", {}).get("google_hotels_url", "")),
        "checked": _now().date().isoformat(),
        "source": "Google Hotels",
    }


def _photo(item):
    """The first photo Google Hotels shows for this hotel (served by Google), or ""."""
    for image in item.get("images") or []:
        src = str((image or {}).get("thumbnail", "")) if isinstance(image, dict) else ""
        if src.startswith("https://") and len(src) < 1000:
            return src
    return ""


def _site(link):
    link = str(link or "")
    return link if link.startswith(("https://", "http://")) and len(link) < 500 else ""


def hotel_list(
    query,
    check_in,
    check_out,
    currency="USD",
    client=None,
    cheapest=False,
    max_price=None,
    stars=None,
    top_rated=False,
    asked=True,
):
    """Hotels Google Hotels lists for a search such as "hotels near the Louvre, Paris", with
    their real price for these nights. From the chat (asked) the reserve may be used.

    stars: only hotels of this class (2–5); top_rated: best guest rating first."""
    if not _future(check_in) or currency != "USD":
        return None
    try:
        nights = (
            datetime.date.fromisoformat(check_out) - datetime.date.fromisoformat(check_in)
        ).days
    except (TypeError, ValueError):
        return None
    if nights < 1:
        return None
    params = {
        "engine": "google_hotels",
        "q": query,
        "check_in_date": check_in,
        "check_out_date": check_out,
        "adults": "1",
        "currency": currency,
        "hl": "en",
        "gl": "us",
    }
    if cheapest:
        params["sort_by"] = "3"
    if max_price:
        params["max_price"] = str(int(max_price))
    if stars:
        params["hotel_class"] = str(int(stars))
    if top_rated and not cheapest:
        params["sort_by"] = "8"
    data = _search(params, client, asked=asked)
    if not data:
        return None
    hotels = []
    for item in data.get("properties") or []:
        try:
            night = float(item["rate_per_night"]["extracted_lowest"])
            total = float((item.get("total_rate") or {}).get("extracted_lowest") or night * nights)
            spot = item["gps_coordinates"]
            lat, lon = float(spot["latitude"]), float(spot["longitude"])
        except (KeyError, TypeError, ValueError):
            continue
        if night <= 0 or str(item.get("type", "hotel")).lower() != "hotel":
            continue
        hotels.append(
            {
                "name": str(item.get("name", ""))[:120],
                "latitude": lat,
                "longitude": lon,
                "per_night": f"{night:.2f}",
                "total": f"{total:.2f}",
                "nights": nights,
                "currency": currency,
                "stars": item.get("extracted_hotel_class"),
                "rating": item.get("overall_rating"),
                "reviews": item.get("reviews"),
                "photo": _photo(item),
                # Google gives hostels a class too; a traveller choosing stars wants a hotel.
                "hostel": bool(
                    re.search(
                        r"\b(hostels?|ostello|albergue|backpackers?|dorms?|dormitor(y|ies)|yha|camping|campsite|campground)\b",
                        f"{item.get('name', '')} {item.get('description', '')}",
                        re.I,
                    )
                ),
                "website": _site(item.get("link")),
            }
        )
    return {
        "hotels": hotels,
        "link": str(data.get("search_metadata", {}).get("google_hotels_url", "")),
        "checked": _now().date().isoformat(),
    }
