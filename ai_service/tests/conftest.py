import pytest

from ai_service import discovery, generation, local_places


@pytest.fixture(autouse=True)
def isolated_place_cache(tmp_path, monkeypatch):
    """No test reads or writes the real on-disk place cache."""
    # Price estimates have their own tests; other tests check the plan without them.
    monkeypatch.setenv("PRICE_ESTIMATES", "0")
    monkeypatch.setenv("SIGHT_HOURS", "0")
    monkeypatch.setenv("OFFICIAL_PRICES", "0")
    monkeypatch.setenv("OFFICIAL_PRICE_CACHE_FILE", str(tmp_path / "official-prices.json"))
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    monkeypatch.delenv("SERPAPI_API_KEY", raising=False)
    monkeypatch.setenv("LIVE_PRICE_CACHE_FILE", str(tmp_path / "live-prices.json"))
    from ai_service import live_prices

    monkeypatch.setattr(live_prices, "_left", {"at": None, "value": None})
    monkeypatch.setenv("PRICE_CACHE_FILE", str(tmp_path / "price-cache.json"))
    monkeypatch.setattr(discovery, "CACHE_FILE", tmp_path / "places-cache.json")
    # Tests use their own fixtures, not the built-in city list.
    monkeypatch.setattr(discovery, "_SEED", {})
    discovery._KNOWN.clear()
    local_places._CACHE.clear()
    yield
    discovery._KNOWN.clear()


@pytest.fixture(autouse=True)
def no_map_search(request, monkeypatch):
    """Map searches find nothing unless a test supplies its own results (`map_search`)."""
    if "map_search" not in request.fixturenames:
        monkeypatch.setattr(local_places, "_search", lambda *a, **k: [])
    if "auto_hotel" not in request.fixturenames:
        # Build tests check places and times; the automatic hotel has its own tests.
        monkeypatch.setattr(discovery, "add_hotel", lambda plan, client=None: plan)
        monkeypatch.setattr(generation, "add_hotel", lambda plan, client=None: plan)


@pytest.fixture
def auto_hotel():
    """Keep the real automatic hotel step in this test."""


@pytest.fixture
def map_search(monkeypatch):
    """Answer map searches from a dict: query -> list of Nominatim-style results."""
    answers = {}
    seen = []

    def fake(query, lat, lon, reach, client):
        seen.append(query)
        return answers.get(query, [])

    monkeypatch.setattr(local_places, "_search", fake)
    fake.answers, fake.seen = answers, seen
    return fake
