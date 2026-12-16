import types

import httpx

from ai_service import generation
from ai_service.generation import stay_walks


class Point:
    def __init__(self, id, lat, lon):
        self.id, self.latitude, self.longitude = id, lat, lon

    def model_dump(self):
        return {"latitude": self.latitude, "longitude": self.longitude}


STAY = Point("stay", 41.9008, 12.4936)
VENUES = [Point("a", 41.8986, 12.4769), Point("b", 41.9022, 12.4539), Point("c", 41.89, 12.49)]
DAYS = [
    types.SimpleNamespace(place_ids=["a", "c"]),
    types.SimpleNamespace(place_ids=["b"]),
    types.SimpleNamespace(place_ids=[]),
]


def client(handler):
    seen = []

    def wrapped(request):
        seen.append(request)
        return handler(request)

    c = httpx.Client(transport=httpx.MockTransport(wrapped))
    c.seen = seen
    return c


def test_each_days_first_walk_from_the_hotel_is_checked_in_one_request(monkeypatch):
    monkeypatch.setattr(generation.time, "sleep", lambda s: None)
    ok = {"code": "Ok", "durations": [[0, 1260, 3900]]}  # 21 min walk; 65 min is too far
    with client(lambda r: httpx.Response(200, json=ok)) as c:
        checked = stay_walks(STAY, DAYS, VENUES, c)
        assert len(c.seen) == 1
        url = str(c.seen[0].url)
    assert "/routed-foot/table/v1/driving/12.4936,41.9008;12.4769,41.8986;12.4539,41.9022" in url
    assert "sources=0" in url
    assert checked == {"a": 21}  # the long way keeps the transit estimate


def test_routing_trouble_falls_back_to_the_estimate(monkeypatch):
    monkeypatch.setattr(generation.time, "sleep", lambda s: None)
    for handler in (
        lambda r: httpx.Response(503),
        lambda r: httpx.Response(200, json={"code": "NoRoute"}),
        lambda r: httpx.Response(200, json={"code": "Ok", "durations": [[0, -5, "x"]]}),
    ):
        with client(handler) as c:
            assert stay_walks(STAY, DAYS, VENUES, c) == {}
    with client(lambda r: httpx.Response(200)) as c:
        assert stay_walks(None, DAYS, VENUES, c) == {}
        assert not c.seen
