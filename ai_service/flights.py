"""Live Duffel flight search. Test fares and booking operations are excluded."""

import os
import re
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation

import httpx
from pydantic import Field, model_validator

from .models import CURRENCIES, StrictModel
from .providers import ProviderError, response_json


class FlightSearch(StrictModel):
    # One airport code, or up to three of one city ("CIA,FCO"), searched together.
    origin: str = Field(pattern=r"^[A-Z]{3}(?:,[A-Z]{3}){0,2}$")
    destination: str = Field(pattern=r"^[A-Z]{3}(?:,[A-Z]{3}){0,2}$")
    departure_date: date
    return_date: date | None
    adults: int = Field(strict=True, ge=1, le=6)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    non_stop: bool = Field(strict=True)

    @model_validator(mode="after")
    def valid_dates(self):
        if self.currency not in CURRENCIES:
            raise ValueError("Use a supported currency code.")
        if (
            set(self.origin.split(",")) & set(self.destination.split(","))
            or self.departure_date < datetime.now(timezone.utc).date()
        ):
            raise ValueError("Choose different airports and a future departure date.")
        # A day trip flies out and back on the same day.
        if self.return_date and self.return_date < self.departure_date:
            raise ValueError("The return flight must be on or after the departure day.")
        if (self.departure_date - datetime.now(timezone.utc).date()).days > 330:
            raise ValueError("Flight search currently supports departures within 330 days.")
        return self


def ready():
    token = os.getenv("DUFFEL_ACCESS_TOKEN", "")
    return (
        os.getenv("FLIGHTS_ENABLED") == "1"
        and token.startswith("duffel_live_")
        and len(token) <= 5000
        and not any(c.isspace() for c in token)
    )


def safe_code(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Z0-9]{2,3}", value):
        raise ValueError("Invalid flight code")
    return value


def parse_offers(raw, body):
    data = raw.get("data")
    if not isinstance(data, list) or len(data) > 5:
        raise ValueError("Invalid offers")
    offers = []
    for item in data:
        if item.get("live_mode") is not True:
            raise ValueError("Test fares are not current offers")
        if not isinstance(item.get("total_amount"), str):
            raise ValueError("Invalid fare")
        amount = Decimal(item["total_amount"])
        currency = item["total_currency"]
        if (
            not amount.is_finite()
            or amount < 0
            or amount > 99999999
            or not re.fullmatch(r"[A-Z]{3}", currency)
        ):
            raise ValueError("Invalid fare")
        expires = datetime.fromisoformat(item["expires_at"].replace("Z", "+00:00"))
        if not expires.tzinfo or expires <= datetime.now(timezone.utc):
            raise ValueError("Expired offer")
        if len(item.get("passengers", [])) != body.adults:
            raise ValueError("Wrong passenger count")
        legs = []
        slices = item["slices"]
        if len(slices) != (2 if body.return_date else 1):
            raise ValueError("Invalid journey")
        for n, journey in enumerate(slices):
            segments = journey["segments"]
            if not isinstance(segments, list) or not 1 <= len(segments) <= 4:
                raise ValueError("Invalid segments")
            trip = []
            for segment in segments:
                departure_at = datetime.fromisoformat(segment["departing_at"])
                arrival_at = datetime.fromisoformat(segment["arriving_at"])
                operator = segment["operating_carrier"]["name"]
                if not isinstance(operator, str) or not operator.strip() or len(operator) > 150:
                    raise ValueError("Missing operating airline")
                number = str(segment["marketing_carrier_flight_number"])
                if not re.fullmatch(r"[0-9A-Z]{1,6}", number):
                    raise ValueError("Invalid flight number")
                trip.append(
                    {
                        "from": safe_code(segment["origin"]["iata_code"]),
                        "to": safe_code(segment["destination"]["iata_code"]),
                        "departure": departure_at.isoformat(),
                        "arrival": arrival_at.isoformat(),
                        "carrier": safe_code(segment["marketing_carrier"]["iata_code"]),
                        "operator": operator,
                        "number": number,
                    }
                )
            expected_date = body.departure_date if n == 0 else body.return_date
            if datetime.fromisoformat(trip[0]["departure"]).date() != expected_date:
                raise ValueError("Wrong flight date")
            metro = {
                "NYC": {"JFK", "LGA", "EWR"},
                "ROM": {"FCO", "CIA"},
                "PAR": {"CDG", "ORY", "BVA"},
                "LON": {"LHR", "LGW", "LCY", "LTN", "STN", "SEN"},
                "TYO": {"HND", "NRT"},
                "IST": {"IST", "SAW"},
            }
            start, end = (
                (body.origin, body.destination) if n == 0 else (body.destination, body.origin)
            )
            if trip[0]["from"] not in metro.get(start, {start}) or trip[-1]["to"] not in metro.get(
                end, {end}
            ):
                raise ValueError("Wrong flight airports")
            if body.non_stop and len(trip) != 1:
                raise ValueError("Wrong stop filter")
            if any(a["to"] != b["from"] for a, b in zip(trip, trip[1:])):
                raise ValueError("Disconnected segments")
            legs.append(trip)
        offers.append(
            {
                "amount": str(amount),
                "currency": currency,
                "journeys": legs,
                "expires_at": expires.isoformat(),
            }
        )
    return offers


def source():
    """Who answers a flight search: Duffel when connected, else Google Flights via SerpApi."""
    from . import live_prices

    return "Duffel" if ready() else "Google Flights" if live_prices.enabled() else None


def _iso(value):
    """ "2027-04-12 16:05" -> "2027-04-12T16:05" (airport-local time)."""
    found = re.fullmatch(r"(\d{4}-\d{2}-\d{2}) (\d{1,2}):(\d{2})", str(value or "").strip())
    return f"{found.group(1)}T{int(found.group(2)):02d}:{found.group(3)}" if found else ""


def google_search(body, client=None):
    """Real fares from Google Flights for this route and these dates. Nothing is booked."""
    from . import live_prices

    params = {
        "engine": "google_flights",
        "departure_id": body.origin,
        "arrival_id": body.destination,
        "outbound_date": body.departure_date.isoformat(),
        "currency": body.currency,
        "hl": "en",
        "gl": "us",
        "adults": str(body.adults),
        "type": "1" if body.return_date else "2",
    }
    if body.return_date:
        params["return_date"] = body.return_date.isoformat()
    if body.non_stop:
        params["stops"] = "1"
    data = live_prices._search(params, client)
    if data is None:
        raise ProviderError(
            "Current fares could not be checked just now. Use Google Flights below to see them."
        )
    offers = []
    for raw in (data.get("best_flights") or []) + (data.get("other_flights") or []):
        try:
            amount = Decimal(str(raw["price"]))
            legs = [
                {
                    "from": safe_code(leg["departure_airport"]["id"]),
                    "to": safe_code(leg["arrival_airport"]["id"]),
                    "departure": _iso(leg["departure_airport"]["time"]),
                    "arrival": _iso(leg["arrival_airport"]["time"]),
                    "carrier": str(leg.get("airline", ""))[:60],
                    "operator": str(leg.get("airline", ""))[:60],
                    "number": re.sub(r"[^A-Z0-9 ]", "", str(leg.get("flight_number", "")))[:10],
                }
                for leg in raw["flights"]
            ]
        except (KeyError, TypeError, ValueError, InvalidOperation):
            continue
        if amount <= 0 or not legs or any(not leg["departure"] for leg in legs):
            continue
        offers.append({"amount": f"{amount:.2f}", "currency": body.currency, "journeys": [legs]})
    offers.sort(key=lambda o: Decimal(o["amount"]))
    return {
        "offers": offers[:5],
        "source": "Google Flights",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "live": True,
        "round_trip": bool(body.return_date),
        "link": str(data.get("search_metadata", {}).get("google_flights_url", ""))[:2000],
    }


def search(body, client=None):
    if not ready() and source() == "Google Flights":
        return google_search(body, client)
    # The provider takes one airport each way: the first, the main one.
    body = body.model_copy(
        update={"origin": body.origin.split(",")[0], "destination": body.destination.split(",")[0]}
    )
    if not ready():
        raise ProviderError(
            "In-app flight prices are not connected. Use Search current flights to compare fares with the provider."
        )
    token = os.environ["DUFFEL_ACCESS_TOKEN"]
    owned = client is None
    if owned:
        client = httpx.Client()
    try:
        headers = {
            "Authorization": f"Bearer {token}",
            "Duffel-Version": "v2",
            "Accept": "application/json",
        }
        slices = [
            {
                "origin": body.origin,
                "destination": body.destination,
                "departure_date": body.departure_date.isoformat(),
            }
        ]
        if body.return_date:
            slices.append(
                {
                    "origin": body.destination,
                    "destination": body.origin,
                    "departure_date": body.return_date.isoformat(),
                }
            )
        request = {
            "slices": slices,
            "passengers": [{"type": "adult"} for _ in range(body.adults)],
            "cabin_class": "economy",
        }
        if body.non_stop:
            request["max_connections"] = 0
        created_response = client.post(
            "https://api.duffel.com/air/offer_requests",
            params={"return_offers": "false", "supplier_timeout": 3000},
            json={"data": request},
            headers=headers,
            timeout=5,
            follow_redirects=False,
        )
        if created_response.status_code != 201 or len(created_response.content) > 2_000_000:
            raise ValueError("Flight search was not created")
        created = created_response.json()
        if not isinstance(created, dict):
            raise ValueError("Invalid search response")
        data = created.get("data")
        if (
            not isinstance(data, dict)
            or data.get("live_mode") is not True
            or not re.fullmatch(r"orq_[A-Za-z0-9_]{1,96}", data.get("id", ""))
        ):
            raise ValueError("Invalid live search")
        raw = response_json(
            client.get(
                "https://api.duffel.com/air/offers",
                params={"offer_request_id": data["id"], "limit": 5, "sort": "total_amount"},
                headers=headers,
                timeout=2,
                follow_redirects=False,
            )
        )
        offers = parse_offers(raw, body)
        return {
            "offers": offers,
            "source": "Duffel",
            "checked_at": datetime.now(timezone.utc).isoformat(),
            "live": True,
        }
    except (
        httpx.HTTPError,
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
        InvalidOperation,
        ProviderError,
    ) as error:
        raise ProviderError(
            "Flight prices could not be checked. Your itinerary is unchanged. Try again or search directly with the provider."
        ) from error
    finally:
        if owned:
            client.close()
