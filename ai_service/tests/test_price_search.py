import datetime
import json

import httpx
import pytest

from ai_service import price_search
from ai_service.price_search import Found, Reading, add_web_prices

TODAY = datetime.date(2026, 12, 17)


def plan(currency="EUR"):
    def stop(title, cost=None):
        return {
            "activity_id": f"a-{title}",
            "title": title,
            "place": {"name": title, "latitude": 41.89, "longitude": 12.49},
            "notes": "",
            "costs": [
                cost or {"category": "activity", "estimated_amount": None, "estimate_source": "x"}
            ],
        }

    return {
        "details": {
            "currency_code": currency,
            "destination": {"city_name": "Rome", "country_code": "IT", "country_name": "Italy"},
        },
        "days": [
            {
                "day_date": "2027-04-12",
                "activities": [
                    stop("Colosseum"),
                    stop("Pantheon"),
                    stop("Unknown Gallery"),
                    stop(
                        "Capitoline Museums",
                        {
                            "category": "activity",
                            "estimated_amount": "15.00",
                            "estimate_source": "Listed",
                        },
                    ),
                ],
            }
        ],
    }


class Search:
    """A stand-in for the search service: answers per query, counts calls."""

    def __init__(self, status=200):
        self.calls = []
        self.status = status

    def handler(self, request):
        query = json.loads(request.content)["query"]
        self.calls.append(query)
        assert request.headers["Authorization"] == "Bearer test-key"
        if self.status != 200:
            return httpx.Response(self.status, json={})
        name = query.split(" Rome")[0]
        return httpx.Response(
            200,
            json={
                "results": [
                    {
                        "url": f"https://official.example/{name.replace(' ', '-')}",
                        "title": f"{name} tickets",
                        "content": f"{name}: tickets and opening hours",
                    }
                ]
            },
        )


@pytest.fixture
def setup(monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "test-key")
    search = Search()
    client = httpx.Client(transport=httpx.MockTransport(lambda r: search.handler(r)))
    read = {"calls": 0}

    def fake_read(_client, places):
        read["calls"] += 1
        names = {p["id"]: p["name"] for p in places}
        answers = {
            "Colosseum": Found(
                id="", found=True, amount=18, currency="EUR", hours="9:00–19:15", source=1
            ),
            "Pantheon": Found(id="", found=True, free=False, amount=5, currency="EUR", source=1),
            "Unknown Gallery": Found(id="", found=False),
        }
        return Reading(places=[answers[names[i]].model_copy(update={"id": i}) for i in names])

    monkeypatch.setattr(price_search, "_read", fake_read)
    return search, client, read


def costs(p):
    return {a["title"]: a["costs"][0] for a in p["days"][0]["activities"]}


def test_found_prices_carry_their_source_and_unknown_places_keep_estimates(setup):
    search, client, read = setup
    p = add_web_prices(plan(), client, today=TODAY)
    got = costs(p)
    assert got["Colosseum"]["estimated_amount"] == "18.00"
    assert (
        got["Colosseum"]["estimate_source"]
        == "Found on official.example (17 Dec); check before you go"
    )
    colosseum = p["days"][0]["activities"][0]
    assert "https://official.example/Colosseum" in colosseum["notes"]
    assert "9:00–19:15" in colosseum["notes"]
    assert got["Pantheon"]["estimated_amount"] == "5.00"
    assert got["Unknown Gallery"]["estimated_amount"] is None  # nothing invented
    # A price a source already listed is never replaced.
    assert got["Capitoline Museums"] == {
        "category": "activity",
        "estimated_amount": "15.00",
        "estimate_source": "Listed",
    }
    assert len(search.calls) == 3 and read["calls"] == 1


def test_each_place_is_searched_once_then_read_from_the_cache(setup):
    search, client, read = setup
    add_web_prices(plan(), client, today=TODAY)
    again = add_web_prices(plan("USD"), client, today=TODAY + datetime.timedelta(days=5))
    assert len(search.calls) == 3 and read["calls"] == 1  # no new searches
    assert costs(again)["Colosseum"]["estimated_amount"] == f"{18 / 0.92:.2f}"
    # Not found is re-checked after a week; found prices after a month.
    add_web_prices(plan(), client, today=TODAY + datetime.timedelta(days=8))
    assert len(search.calls) == 4


def test_a_source_number_the_results_do_not_have_is_not_used(setup, monkeypatch):
    _, client, _ = setup
    monkeypatch.setattr(
        price_search,
        "_read",
        lambda c, places: Reading(
            places=[
                Found(id=p["id"], found=True, amount=9, currency="EUR", source=7) for p in places
            ]
        ),
    )
    got = costs(add_web_prices(plan(), client, today=TODAY))
    assert got["Colosseum"]["estimated_amount"] is None


def test_without_a_key_or_with_the_allowance_used_up_nothing_changes(setup, monkeypatch):
    search, client, read = setup
    search.status = 432  # the service's "plan limit reached"
    before = plan()
    assert add_web_prices(plan(), client, today=TODAY) == before
    assert read["calls"] == 0
    monkeypatch.delenv("TAVILY_API_KEY")
    assert add_web_prices(plan(), client, today=TODAY) == before


def test_no_ai_available_keeps_estimates_and_caches_nothing(setup, monkeypatch):
    from ai_service.providers import ProviderError

    search, client, _ = setup

    def fail(c, places):
        raise ProviderError("quota")

    monkeypatch.setattr(price_search, "_read", fail)
    assert (
        costs(add_web_prices(plan(), client, today=TODAY))["Colosseum"]["estimated_amount"] is None
    )
    add_web_prices(plan(), client, today=TODAY)
    assert len(search.calls) == 6  # searched again: nothing was cached
