import httpx
import pytest

from ai_service import hotels
from ai_service.hotels import HotelRequest, budget_tier, hotel_picks


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    hotels._PICKS.clear()
    monkeypatch.setattr(hotels.time, "sleep", lambda s: None)
    yield
    hotels._PICKS.clear()


def osm(name, kind="hotel", stars=None, lat=38.714, lon=-9.139, website=""):
    tags = {}
    if stars:
        tags["stars"] = str(stars)
    if website:
        tags["website"] = website
    return {
        "name": name,
        "type": kind,
        "lat": str(lat),
        "lon": str(lon),
        "osm_type": "node",
        "osm_id": abs(hash(name)) % 10**8,
        "extratags": tags,
    }


RESULTS = [
    osm("Grand Palace Hotel", stars=5, lat=38.716, website="https://grand.example"),
    osm("Central Four", stars=4, lat=38.7141),
    osm("Corner Three", stars=3, lat=38.7142),
    osm("Backpackers Rossio", kind="hostel"),
    osm("Airbnb - Jose", kind="hotel"),
    osm("Hotel", kind="hotel"),
    osm("Building Site", kind="construction"),
    osm("Evil", website="javascript:alert(1)", stars=4, lat=38.73),
    osm("Seven Hills Hotel вид с крыши", stars=4, lat=38.7143),
]


def plan(amount, days=4, currency="EUR"):
    return {
        "details": {
            "budget_amount": amount,
            "currency_code": currency,
            "day_count": days,
            "destination": {"latitude": 38.7223, "longitude": -9.1393},
        },
        "days": [
            {
                "activities": [
                    {"place": {"name": "A", "latitude": 38.7139, "longitude": -9.1335}},
                    {"place": {"name": "B", "latitude": 38.7139, "longitude": -9.1394}},
                    {"place": None},
                ]
            }
        ],
    }


def client(status=200, body=RESULTS):
    seen = []

    def handler(request):
        seen.append(request)
        return httpx.Response(status, json=body)

    c = httpx.Client(transport=httpx.MockTransport(handler))
    c.seen = seen
    return c


@pytest.mark.parametrize(
    ("amount", "currency", "tier"),
    [
        ("120.00", "EUR", "budget"),
        ("600.00", "EUR", "mid"),
        ("2000.00", "EUR", "comfort"),
        ("0.00", "EUR", "mid"),
        ("90000", "JPY", "mid"),
        ("500.00", "XYZ", "mid"),
    ],
)
def test_the_budget_per_day_chooses_a_hotel_class(amount, currency, tier):
    assert budget_tier(plan(amount, currency=currency)["details"])[0] == tier


def test_picks_match_the_class_and_skip_unusable_listings():
    with client() as c:
        mid = hotel_picks(HotelRequest(plan=plan("600.00")), c)
        comfort = hotel_picks(HotelRequest(plan=plan("2000.00")), c)
        budget = hotel_picks(HotelRequest(plan=plan("120.00")), c)
        assert len(c.seen) == 1  # the area's hotels are looked up once
    names = [h["name"] for h in mid["picks"]]
    assert mid["tier_label"] == "Mid-range" and names[:2] == ["Central Four", "Corner Three"]
    assert not {"Airbnb - Jose", "Hotel", "Building Site"} & set(names)
    assert "Seven Hills Hotel" in names
    assert comfort["picks"][0]["name"] == "Grand Palace Hotel"
    assert comfort["picks"][0]["website"] == "https://grand.example"
    assert budget["picks"][0]["name"] == "Backpackers Rossio"
    assert all(h["walk_minutes"] >= 5 for h in mid["picks"])
    listed = next(iter(hotels._PICKS.values()))
    evil = next(h for h in listed if h["name"] == "Evil")
    assert evil["website"] == ""  # a script link is never kept


def test_an_unavailable_map_service_is_a_clean_error():
    with client(status=503) as c, pytest.raises(hotels.ProviderError):
        hotel_picks(HotelRequest(plan=plan("600.00")), c)


def test_a_class_missing_nearby_is_looked_for_a_little_further():
    near = [osm("Corner Three", stars=3)]
    far = [osm("Corner Three", stars=3), osm("Grand Further", stars=5, lat=38.73)]
    calls = []

    def handler(request):
        calls.append(request.url.params["viewbox"])
        return httpx.Response(200, json=near if len(calls) == 1 else far)

    with httpx.Client(transport=httpx.MockTransport(handler)) as c:
        picks = hotel_picks(HotelRequest(plan=plan("2000.00")), c)["picks"]
    assert len(calls) == 2 and calls[0] != calls[1]
    assert picks[0]["name"] == "Grand Further" and picks[0]["matches"] is True
    assert [p["name"] for p in picks].count("Corner Three") == 1


def test_every_build_gets_the_budget_hotel_and_days_start_there(auto_hotel):
    from ai_service.hotels import add_hotel

    trip = plan("2000.00")  # EUR 500 a day: comfort, so the 4-star wins
    trip["planning"] = {
        "method": "discovery",
        "routes": "estimated",
        "preferences": {"pace": 2, "stay": None},
    }
    trip["days"][0]["activities"][0]["travel_minutes_before"] = 0
    hotels = [osm("Corner Three", stars=3), osm("Grand Four", stars=4, lat=38.7146)]
    with httpx.Client(
        transport=httpx.MockTransport(lambda r: httpx.Response(200, json=hotels))
    ) as c:
        add_hotel(trip, c)
    stay = trip["planning"]["preferences"]["stay"]
    assert stay["label"].startswith("Grand Four") and stay["source_url"].startswith(
        "https://www.openstreetmap.org/"
    )
    first = trip["days"][0]["activities"][0]
    assert first["travel_minutes_before"] >= 1


def test_a_hotel_the_traveller_named_is_kept(auto_hotel):
    from ai_service.hotels import add_hotel

    trip = plan("600.00")
    mine = {"label": "My Aunt's Flat", "latitude": 38.7, "longitude": -9.1, "source_url": ""}
    trip["planning"] = {"preferences": {"stay": mine}}
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(500))) as c:
        add_hotel(trip, c)
    assert trip["planning"]["preferences"]["stay"] == mine


def test_no_hotel_found_leaves_the_plan_as_it_was(auto_hotel):
    from ai_service.hotels import add_hotel

    trip = plan("600.00")
    trip["planning"] = {"preferences": {"stay": None}}
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503))) as c:
        add_hotel(trip, c)
    assert trip["planning"]["preferences"]["stay"] is None


def test_each_city_gets_hotels_near_its_own_days():
    trip = plan("600.00", days=2)
    porto = {"city_name": "Porto", "country_code": "PT", "latitude": 41.15, "longitude": -8.61}
    trip["days"].append(
        {"activities": [{"place": {"name": "Ribeira", "latitude": 41.1406, "longitude": -8.6131}}]}
    )
    trip["planning"] = {"preferences": {"cities": [{"destination": porto, "days": 1}]}}
    boxes = []

    def handler(request):
        boxes.append(request.url.params["viewbox"])
        return httpx.Response(200, json=[osm("Porto Inn", stars=3, lat=41.141, lon=-8.613)])

    with httpx.Client(transport=httpx.MockTransport(handler)) as c:
        picks = hotel_picks(HotelRequest(plan=trip, city=1), c)
    # The search is around Porto's stop, not Lisbon's.
    assert all("41.1" in box for box in boxes)
    assert picks["picks"][0]["name"] == "Porto Inn"
    with pytest.raises(ValueError):
        hotel_picks(HotelRequest(plan=trip, city=2), client())
