"""Real entry prices: read from the place's own website or records, never estimated."""

import datetime

import httpx
import pytest

from ai_service import official_prices as op
from ai_service.providers import ProviderError

TODAY = datetime.date(2026, 12, 18)

HOME = """<html><body><nav><a href="/news/gala">Gala night</a>
<a href="/en/tickets/">Tickets and prices</a><a href="/visit">Plan your visit</a></nav>
<p>Welcome to the museum. Contact info@museum.example or +39 055 123 4567.</p></body></html>"""
TICKETS = """<html><body><script>var x = "€ 999";</script>
<h1>Tickets</h1><p>Full ticket € 16,00. Reduced ticket € 2,00 for EU citizens aged 18-25.</p>
<p>Free admission for children under 18 and on the first Sunday of the month.</p></body></html>"""


@pytest.fixture(autouse=True)
def on(monkeypatch):
    monkeypatch.setenv("OFFICIAL_PRICES", "1")
    monkeypatch.setattr(op, "_public_host", lambda url: True)


def site(pages, wikidata=None, osm=None):
    def handler(request):
        url = str(request.url)
        if "wikidata.org/w/api.php" in url:
            return httpx.Response(200, json={"entities": wikidata or {}})
        if "nominatim" in url:
            return httpx.Response(200, json=osm or [])
        for prefix, body in pages.items():
            if url.rstrip("/") == prefix.rstrip("/"):
                return httpx.Response(200, text=body, headers={"content-type": "text/html"})
        return httpx.Response(404)

    return httpx.Client(transport=httpx.MockTransport(handler))


def entity(website=None, fees=()):
    claims = {}
    if website:
        claims["P856"] = [{"mainsnak": {"datavalue": {"value": website}}}]
    claims["P2555"] = [
        {
            "mainsnak": {
                "datavalue": {
                    "value": {"amount": f"+{a}", "unit": "http://www.wikidata.org/entity/Q4916"}
                }
            },
            "qualifiers": {"P585": [{"datavalue": {"value": {"time": f"+{y}-01-01T00:00:00Z"}}}]},
        }
        for a, y in fees
    ]
    return {"claims": claims}


def no_ai(monkeypatch):
    def refuse(*a, **k):
        raise ProviderError("no AI")

    monkeypatch.setattr("ai_service.ai.structured", refuse)


def test_the_ticket_page_price_is_read_from_the_official_website(monkeypatch):
    no_ai(monkeypatch)
    client = site(
        {"https://museum.example/": HOME, "https://museum.example/en/tickets/": TICKETS},
        wikidata={"Q1": entity("https://museum.example/")},
    )
    found = op.confirm(
        [{"source": "https://www.wikidata.org/wiki/Q1", "name": "City Museum"}],
        client,
        "EUR",
        today=TODAY,
    )["https://www.wikidata.org/wiki/Q1"]
    assert found["found"] and not found["free"]
    assert (found["amount"], found["currency"]) == (16.0, "EUR")
    assert found["url"] == "https://museum.example/en/tickets/"
    assert op.label(found) == "Official price EUR 16.00 on museum.example, checked 18 Dec"


def test_a_number_the_ai_names_must_be_on_the_page(monkeypatch):
    from ai_service.official_prices import Pick, Picks

    def invent(client, schema, name, instructions, payload, tokens):
        # The reader never sees contact details (free-AI terms), only price passages.
        text = str(payload)
        assert "info@museum.example" not in text and "+39 055" not in text
        assert "999" not in text  # scripts are not page text
        return Picks(places=[Pick(id="s0", found=True, amount=14.0, currency="EUR", passage=1)])

    monkeypatch.setattr("ai_service.ai.structured", invent)
    client = site(
        {"https://museum.example/": HOME, "https://museum.example/en/tickets/": TICKETS},
        wikidata={"Q1": entity("https://museum.example/")},
    )
    found = op.confirm(
        [{"source": "https://www.wikidata.org/wiki/Q1", "name": "City Museum"}],
        client,
        "EUR",
        today=TODAY,
    )
    assert not found["https://www.wikidata.org/wiki/Q1"]["found"]


def test_free_for_some_visitors_is_not_free(monkeypatch):
    from ai_service.official_prices import Pick, Picks

    def say_free(client, schema, name, instructions, payload, tokens):
        n = next(
            i
            for i, p in enumerate(payload["places"][0]["passages"], 1)
            if "Free admission" in p["text"]
        )
        return Picks(places=[Pick(id="s0", found=True, free=True, passage=n)])

    monkeypatch.setattr("ai_service.ai.structured", say_free)
    client = site(
        {"https://museum.example/": HOME, "https://museum.example/en/tickets/": TICKETS},
        wikidata={"Q1": entity("https://museum.example/")},
    )
    found = op.confirm(
        [{"source": "https://www.wikidata.org/wiki/Q1", "name": "City Museum"}],
        client,
        "EUR",
        today=TODAY,
    )["https://www.wikidata.org/wiki/Q1"]
    assert not found.get("free")


def test_squares_and_map_tags_need_no_website(monkeypatch):
    no_ai(monkeypatch)
    client = site(
        {},
        osm=[
            {"osm_type": "node", "osm_id": 5, "extratags": {"fee": "no"}},
            {"osm_type": "way", "osm_id": 6, "extratags": {"charge": "8 EUR"}},
        ],
    )
    found = op.confirm(
        [
            {"source": "https://www.wikidata.org/wiki/Q9", "name": "Piazza Navona"},
            {"source": "https://www.openstreetmap.org/node/5", "name": "Old Chapel"},
            {"source": "https://www.openstreetmap.org/way/6", "name": "City Tower"},
        ],
        client,
        "EUR",
        today=TODAY,
    )
    assert op.label(found["https://www.wikidata.org/wiki/Q9"]) == (
        "Free: a public place, no ticket needed"
    )
    assert op.label(found["https://www.openstreetmap.org/node/5"]) == (
        "Free entry, listed on OpenStreetMap"
    )
    assert op.label(found["https://www.openstreetmap.org/way/6"]) == (
        "Entry EUR 8.00, listed on OpenStreetMap"
    )


def test_only_a_recent_wikidata_fee_counts(monkeypatch):
    no_ai(monkeypatch)
    year = datetime.date.today().year
    client = site(
        {}, wikidata={"Q2": entity(fees=[(12, year - 1)]), "Q3": entity(fees=[(5, year - 9)])}
    )
    found = op.confirm(
        [
            {"source": "https://www.wikidata.org/wiki/Q2", "name": "Old Fort"},
            {"source": "https://www.wikidata.org/wiki/Q3", "name": "Old Mill"},
        ],
        client,
        "EUR",
        today=TODAY,
    )
    assert found["https://www.wikidata.org/wiki/Q2"]["amount"] == 12.0
    assert not found["https://www.wikidata.org/wiki/Q3"]["found"]


def test_a_build_prefers_priced_sights_but_keeps_named_ones(monkeypatch):
    places = [
        {"id": f"p{n}", "name": name, "tag": tag, "source": f"https://x/{n}", "free": False}
        for n, (name, tag) in enumerate(
            [
                ("Colosseum", "History"),
                ("Unknown Hall", "History"),
                ("Priced Museum", "Art"),
                ("Trattoria", "Food"),
                ("Free Garden", "Nature"),
            ]
        )
    ]
    monkeypatch.setattr(
        op,
        "confirm",
        lambda subjects, *a, **k: {
            "https://x/2": {"found": True, "free": False},
            "https://x/4": {"found": True, "free": True},
        },
    )
    kept = op.keep_priced(places, 1, None, "EUR", named="I must see the Colosseum")
    assert [p["name"] for p in kept] == ["Colosseum", "Priced Museum", "Trattoria", "Free Garden"]
    assert next(p for p in kept if p["name"] == "Free Garden")["free"] is True
    # Too few priced sights for the days: unpriced ones fill in, never an empty day.
    kept = op.keep_priced(places, 3, None, "EUR")
    assert "Unknown Hall" in [p["name"] for p in kept]


def test_plan_stops_show_the_real_price_and_meals_are_untouched(monkeypatch):
    monkeypatch.setattr(
        op,
        "confirm",
        lambda subjects, *a, **k: {
            "https://www.wikidata.org/wiki/Q1": op._found(
                TODAY, "website", "https://museum.example/tickets", False, 16, "EUR"
            )
        },
    )
    plan = {
        "details": {"currency_code": "USD", "destination": {"country_code": "IT"}},
        "planning": {"method": "ai"},
        "days": [
            {
                "activities": [
                    {
                        "activity_id": "place-1",
                        "title": "City Museum",
                        "notes": "Source: https://www.wikidata.org/wiki/Q1\nAI suggestion: art",
                        "place": {"name": "City Museum"},
                        "costs": [
                            {
                                "category": "activity",
                                "estimated_amount": "20.00",
                                "estimate_source": "Estimate: typical entry ticket per person",
                            }
                        ],
                    },
                    {
                        "activity_id": "place-2",
                        "title": "Unknown Hall",
                        "notes": "Source: https://www.wikidata.org/wiki/Q2",
                        "place": {"name": "Unknown Hall"},
                        "costs": [
                            {
                                "category": "activity",
                                "estimated_amount": "20.00",
                                "estimate_source": "Estimate: typical entry ticket",
                            }
                        ],
                    },
                    {
                        "activity_id": "frame-dinner-1",
                        "title": "Dinner at Da Mario",
                        "notes": "",
                        "place": {"name": "Da Mario"},
                        "costs": [
                            {
                                "category": "food",
                                "estimated_amount": "30.00",
                                "estimate_source": "Estimate: typical dinner",
                            }
                        ],
                    },
                ]
            }
        ],
    }
    out = op.apply(plan, client=object())
    museum, hall, dinner = out["days"][0]["activities"]
    assert museum["costs"][0]["estimated_amount"] == f"{16 / 0.92:.2f}"
    assert museum["costs"][0]["estimate_source"].startswith("Official price EUR 16.00")
    assert "Price source: https://museum.example/tickets" in museum["notes"]
    # No stated price: none is invented.
    assert hall["costs"][0]["estimated_amount"] is None
    assert dinner["costs"][0]["estimate_source"] == "Estimate: typical dinner"


def test_the_server_never_reads_a_private_address(monkeypatch):
    monkeypatch.undo()
    for url in (
        "http://127.0.0.1:8010/api",
        "http://localhost/",
        "file:///etc/passwd",
        "https://web.archive.org/web/2007/http://museum.example/",
    ):
        assert not op._public_host(url)


def test_an_edit_prices_only_the_stops_it_adds(monkeypatch):
    from ai_service import day_frame, official_prices

    def priced(plan, client=None, look_up=True):
        for day in plan["days"]:
            for activity in day["activities"]:
                activity["costs"] = [{"category": "activity", "estimated_amount": "23.00"}]
        return plan

    monkeypatch.setattr(official_prices, "apply", priced)
    old = {
        "activity_id": "place-a",
        "costs": [{"category": "activity", "estimated_amount": "17.39"}],
    }
    original = {"planning": {"method": "ai"}, "days": [{"activities": [old]}]}
    new = {"activity_id": "place-b", "costs": []}

    class Request:
        plan = original

        def model_copy(self, update):
            return self

    edited = {"planning": {"method": "ai"}, "days": [{"activities": [dict(old), new]}]}
    monkeypatch.setattr(day_frame, "guard", lambda a, b: None)
    result = day_frame.around_edit(lambda request: {"plan": edited})(Request())
    first, second = result["plan"]["days"][0]["activities"]
    assert first["costs"][0]["estimated_amount"] == "17.39"
    assert second["costs"][0]["estimated_amount"] == "23.00"
