import httpx
import pytest

from ai_service import discovery
from ai_service.discovery import _from_wikidata, wikidata_places


@pytest.fixture(autouse=True)
def fresh_cache(tmp_path, monkeypatch):
    monkeypatch.setattr(discovery, "CACHE_FILE", tmp_path / "places.json")
    discovery._KNOWN.clear()
    yield
    discovery._KNOWN.clear()


def row(qid, name, links, kind, desc="", lat=38.71, lon=-9.13):
    return {
        "item": {"value": f"http://www.wikidata.org/entity/{qid}"},
        "itemLabel": {"value": name},
        "itemDescription": {"value": desc},
        "lat": {"value": str(lat)},
        "lon": {"value": str(lon)},
        "links": {"value": str(links)},
        "type": {"value": f"http://www.wikidata.org/entity/{kind}"},
    }


ROWS = [
    row("Q1", "Castle of Saint George", 31, "Q23413", "castle in Lisbon"),
    row("Q2", "National Azulejo Museum", 17, "Q33506", "tile museum"),
    row("Q2", "National Azulejo Museum", 17, "Q207694", "tile museum"),
    row("Q3", "Q3", 40, "Q16560"),  # unlabelled
    row("Q4", "Big Stadium", 30, "Q570116", "sports venue in Lisbon"),
    row("Q5", "Edward VII Park", 15, "Q22698", "park"),
    row("Q6", "Far Away Fort", 20, "Q57821", lat=39.5),
    row("Q7", "Old Palace", 25, "Q16560", "former royal palace, destroyed in 1755"),
    row("Q8", "Hagia Sophia", 60, "Q32815", "mosque and former church in Istanbul"),
]


def client(status=200, rows=ROWS):
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(status, json={"results": {"bindings": rows}})

    c = httpx.Client(transport=httpx.MockTransport(handler))
    c.seen = seen
    return c


def test_wikidata_rows_merge_types_and_drop_unlabelled_items():
    with client() as c:
        found = wikidata_places(38.72, -9.14, c)
        query = c.seen[0].url.params["query"]
    names = [p["name"] for p in found]
    assert "Old Palace" not in names and names[0] == "Hagia Sophia"
    assert "Q3" not in names
    azulejo = next(p for p in found if p["qid"] == "Q2")
    assert azulejo["kinds"] == ["Art", "Art"]
    assert "Point(-9.14000 38.72000)" in query


def test_interests_come_first_and_sports_or_far_places_need_asking():
    with client() as c:
        known = wikidata_places(38.72, -9.14, c)
    places = _from_wikidata(known, 38.72, -9.14, "parks and gardens", "")
    names = [p["name"] for p in places]
    assert names[0] == "Edward VII Park"
    assert "Big Stadium" not in names and "Far Away Fort" not in names
    assert places[0]["source"] == "https://www.wikidata.org/wiki/Q5"
    skipped = _from_wikidata(known, 38.72, -9.14, "", "castle")
    assert "Castle of Saint George" not in [p["name"] for p in skipped]


def test_an_unavailable_wikidata_returns_nothing_so_wikipedia_takes_over():
    with client(status=503) as c:
        assert wikidata_places(38.72, -9.14, c) == []


def test_a_city_is_looked_up_once():
    with client() as c:
        wikidata_places(38.72, -9.14, c)
        again = wikidata_places(38.721, -9.141, c)
        assert len(c.seen) == 1 and again[0]["name"] == "Hagia Sophia"


def test_a_found_city_is_kept_on_disk_for_the_next_restart():
    with client() as c:
        wikidata_places(38.72, -9.14, c)
    discovery._KNOWN.clear()  # as after a restart
    with client(status=503) as down:
        again = wikidata_places(38.72, -9.14, down)
        assert not down.seen and again[0]["name"] == "Hagia Sophia"


def test_an_old_or_broken_cache_is_ignored(monkeypatch):
    discovery.CACHE_FILE.write_text("not json", encoding="utf-8")
    with client() as c:
        assert wikidata_places(38.72, -9.14, c)
    monkeypatch.setattr(discovery, "CACHE_DAYS", -1)
    discovery._KNOWN.clear()
    with client(status=503) as down:
        assert wikidata_places(38.72, -9.14, down) == []


def test_popular_cities_come_from_the_built_in_list(monkeypatch):
    seed = {
        "38.72,-9.14": {
            "city": "Lisbon",
            "places": [
                {
                    "qid": "Q1",
                    "name": "Belem Tower",
                    "description": "",
                    "latitude": 38.69,
                    "longitude": -9.21,
                    "links": 50,
                    "kinds": ["History"],
                }
            ],
        }
    }
    monkeypatch.setattr(discovery, "_SEED", seed)
    with client(status=503) as down:
        found = wikidata_places(38.725, -9.149, down)  # a slightly different centre
        assert not down.seen and found[0]["name"] == "Belem Tower"
        # Istanbul-style offsets (2.5 km) still match; another city 30 km away does not.
        assert wikidata_places(38.74, -9.11, down)[0]["name"] == "Belem Tower"
        assert wikidata_places(38.98, -9.14, down) == []


def test_the_shipped_city_list_is_well_formed():
    import json

    data = json.loads(discovery.SEED_FILE.read_text(encoding="utf-8"))
    assert len(data) >= 20
    for entry in data.values():
        assert entry["places"] and all(
            p["name"] and -90 <= p["latitude"] <= 90 and p["kinds"] for p in entry["places"]
        )


def test_museum_pieces_and_vanished_places_are_not_stops():
    known = [
        {
            "qid": "Q1",
            "name": "Louvre",
            "description": "art museum in Paris",
            "latitude": 48.8606,
            "longitude": 2.3376,
            "links": 200,
            "kinds": ["Art"],
        },
        {
            "qid": "Q2",
            "name": "Venus de Milo",
            "description": "ancient Greek marble statue",
            "latitude": 48.8607,
            "longitude": 2.3377,
            "links": 120,
            "kinds": ["History"],
        },
        {
            "qid": "Q3",
            "name": "Tuileries Palace",
            "latitude": 48.862,
            "longitude": 2.332,
            "description": "royal palace in Paris which stood on the right bank",
            "links": 90,
            "kinds": ["History"],
        },
        {
            "qid": "Q4",
            "name": "Christ the Redeemer",
            "description": "colossal statue of Jesus",
            "latitude": 48.87,
            "longitude": 2.30,
            "links": 150,
            "kinds": ["History"],
        },
        {
            "qid": "Q5",
            "name": "Old Church",
            "description": "church destroyed in 1755 and rebuilt",
            "latitude": 48.85,
            "longitude": 2.34,
            "links": 40,
            "kinds": ["History"],
        },
    ]
    names = [p["name"] for p in _from_wikidata(known, 48.8566, 2.3522, "", "")]
    assert names == ["Louvre", "Christ the Redeemer", "Old Church"]
    asked = [p["name"] for p in _from_wikidata(known, 48.8566, 2.3522, "ancient sculpture", "")]
    assert "Venus de Milo" in asked


def test_visit_lengths_follow_the_kind_and_fame_of_a_place():
    from ai_service.discovery import visit_minutes

    assert visit_minutes("colosseum ancient roman amphitheatre", 400) == 120
    assert visit_minutes("small local history museum", 20) == 90
    assert visit_minutes("basilica in rome", 30) == 45
    assert visit_minutes("arch of constantine triumphal arch", 150) == 30
    assert visit_minutes("something else", 10) == 60
