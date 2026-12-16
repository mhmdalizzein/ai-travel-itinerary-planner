import pytest

from ai_service import discovery


@pytest.fixture(autouse=True)
def isolated_place_cache(tmp_path, monkeypatch):
    """No test reads or writes the real on-disk place cache."""
    monkeypatch.setattr(discovery, "CACHE_FILE", tmp_path / "places-cache.json")
    # Tests use their own fixtures, not the built-in city list.
    monkeypatch.setattr(discovery, "_SEED", {})
    discovery._KNOWN.clear()
    yield
    discovery._KNOWN.clear()
