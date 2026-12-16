import copy
from datetime import datetime, timezone

import httpx
import pytest
from fastapi.testclient import TestClient

from ai_service.app import create_app
from ai_service.discovery import build_discovery_preview, discover_places, requested_tags
from ai_service.geography import AmbiguousPlace, normalize_city_query, resolve_city
from ai_service.models import PlanningRequest
from ai_service.planner import PlanningError
from ai_service.providers import ProviderError

CITY = {
    "id": 2517117,
    "name": "Granada",
    "country": "Spain",
    "country_code": "ES",
    "timezone": "Europe/Madrid",
    "latitude": 37.18817,
    "longitude": -3.60667,
    "feature_code": "PPLA2",
    "admin1": "Andalusia",
}
PAGES = [
    {
        "pageid": 30543,
        "title": "Alhambra",
        "description": "Palace and fortress complex in Granada, Spain",
        "coordinates": [{"lat": 37.1775, "lon": -3.59}],
    },
    {
        "pageid": 100,
        "title": "Palace of Charles V",
        "description": "Renaissance palace in Granada",
        "coordinates": [{"lat": 37.1769, "lon": -3.5899}],
    },
    {
        "pageid": 101,
        "title": "Court of the Lions",
        "description": "Palace courtyard in the Alhambra",
        "coordinates": [{"lat": 37.1773, "lon": -3.5895}],
    },
    {
        "pageid": 6722777,
        "title": "Granada Cathedral",
        "description": "Roman Catholic church in Andalusia, Spain",
        "coordinates": [{"lat": 37.176, "lon": -3.599}],
    },
    {
        "pageid": 102,
        "title": "Basilica of San Juan de Dios",
        "description": "Baroque basilica in Granada",
        "coordinates": [{"lat": 37.181, "lon": -3.601}],
    },
    {
        "pageid": 103,
        "title": "Sacromonte Abbey",
        "description": "Historic abbey in Granada, Spain",
        "coordinates": [{"lat": 37.1837, "lon": -3.5749}],
    },
    {
        "pageid": 9892028,
        "title": "1066 Granada massacre",
        "description": "Mass killing in Spain",
        "coordinates": [{"lat": 37.1769, "lon": -3.59}],
    },
    {
        "pageid": 38264,
        "title": "Granada",
        "description": "Municipality in Andalusia, Spain",
        "coordinates": [{"lat": 37.175, "lon": -3.6}],
    },
]


@pytest.fixture
def destination():
    return {
        "destination_id": 80,
        "city_name": "Granada",
        "country_code": "ES",
        "timezone_name": "Europe/Madrid",
        "latitude": 37.18817,
        "longitude": -3.60667,
        "country_name": "Spain",
        "region": "Andalusia",
        "geonames_id": 2517117,
        "source_url": "https://www.geonames.org/2517117/",
        "resolved_at": datetime.now(timezone.utc).isoformat(),
    }


@pytest.fixture
def planning_request(destination):
    return PlanningRequest.model_validate(
        {
            "details": {
                "destination": destination,
                "start_date": "2027-04-12",
                "end_date": "2027-04-14",
                "day_count": 3,
                "budget_amount": "400.00",
                "currency_code": "EUR",
                "interests": [{"interest_id": 1, "name": "History"}],
                "traveler_count": 1,
            },
            "preferences": {
                "focus": ["History"],
                "pace": 2,
                "start": "10:15",
                "walking": "walk",
                "avoid": [],
                "exclude": "shopping malls",
                "interests_text": "Moorish architecture, palaces and history",
                "day_style": "Relaxed mornings, photos and local streets",
            },
        }
    )


def client(raw, status=200):
    return httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(status, json=raw)))


def test_global_resolution_uses_a_settlement_not_the_airport():
    airport = {**CITY, "id": 6299336, "name": "Granada Airport", "feature_code": "AIRP"}
    with client({"results": [airport, CITY]}) as c:
        result = resolve_city("Granada, Spain", c)
    assert result["country_code"] == "ES" and result["timezone_name"] == "Europe/Madrid"
    assert result["geonames_id"] == 2517117 and "geonames.org" in result["source_url"]


@pytest.mark.parametrize("variant", ["country", "region"])
def test_ambiguous_city_does_not_silently_pick_a_destination(variant):
    other = {
        **CITY,
        "id": 1,
        **(
            {"country_code": "NI", "country": "Nicaragua"}
            if variant == "country"
            else {"admin1": "Another region"}
        ),
    }
    with client({"results": [CITY, other]}) as c:
        with pytest.raises(ValueError, match="several matches"):
            resolve_city("Granada", c)


def test_country_names_use_current_codes_not_withdrawn_ones():
    seen = []

    def handler(req):
        seen.append(req.url.params.get("countryCode"))
        return httpx.Response(200, json={"results": []})

    for query in ["Paris, France", "London, United Kingdom", "Moscow, Russia"]:
        with httpx.Client(transport=httpx.MockTransport(handler)) as c:
            with pytest.raises(ValueError):
                resolve_city(query, c)
    assert seen == ["FR", "GB", "RU"]


def test_a_dominant_major_city_wins_over_same_name_villages_in_one_country():
    capital = {**CITY, "name": "Berlin", "feature_code": "PPLC", "population": 3426354}
    village = {**CITY, "id": 2, "name": "Berlin", "admin1": "Schleswig-Holstein"}
    with client({"results": [village, capital]}) as c:
        result = resolve_city("Berlin, Spain", c)
    assert result["geonames_id"] == CITY["id"] and "_population" not in result


def test_ambiguous_places_come_back_as_choices_ordered_by_size():
    small = {
        **CITY,
        "id": 1,
        "country_code": "NI",
        "country": "Nicaragua",
        "admin1": "Granada",
        "population": 120000,
    }
    large = {**CITY, "population": 230000}
    with client({"results": [small, large]}) as c:
        with pytest.raises(AmbiguousPlace) as caught:
            resolve_city("Granada", c)
    assert caught.value.choices == [
        f"Granada, {CITY['admin1']}, Spain",
        "Granada, Granada, Nicaragua",
    ]


def test_a_dominant_city_wins_across_countries_without_a_country():
    paris = {
        **CITY,
        "name": "Paris",
        "country_code": "FR",
        "country": "France",
        "timezone": "Europe/Paris",
        "admin1": "Ile-de-France",
        "population": 2138551,
    }
    texas = {
        **CITY,
        "id": 2,
        "name": "Paris",
        "country_code": "US",
        "country": "United States",
        "timezone": "America/Chicago",
        "admin1": "Texas",
        "population": 24782,
    }
    with client({"results": [texas, paris]}) as c:
        assert resolve_city("Paris", c)["country_code"] == "FR"


def test_a_country_alone_asks_which_city():
    with client({"results": []}) as c:
        with pytest.raises(ValueError, match="Which city in Italy"):
            resolve_city("italy", c)


def test_ambiguous_choices_reach_the_api_response(monkeypatch):
    import ai_service.app as app_module

    def ambiguous(query):
        raise AmbiguousPlace("There are several matches.", ["A, B, C", "A, D, E"])

    monkeypatch.setattr(app_module, "resolve_city", ambiguous)
    token = "world-private-test-service-token-with-more-than-32-characters"
    api = TestClient(app_module.create_app(token))
    response = api.post(
        "/v1/destinations/resolve",
        json={"query": "Granada"},
        headers={"X-Service-Token": token},
    )
    assert response.status_code == 422
    assert response.json()["error"]["choices"] == ["A, B, C", "A, D, E"]


def test_similar_sized_same_name_cities_still_ask_for_the_region():
    first = {**CITY, "population": 300000}
    second = {**CITY, "id": 2, "admin1": "Another region", "population": 200000}
    with client({"results": [first, second]}) as c:
        with pytest.raises(ValueError, match="several matches"):
            resolve_city("Granada, Spain", c)


@pytest.mark.parametrize(
    "records",
    [
        [],
        [{**CITY, "latitude": float("inf")}],
        [{**CITY, "timezone": "Invalid/Zone"}],
        [{**CITY, "country_code": "BAD"}],
    ],
)
def test_missing_or_invalid_geography_is_rejected(records):
    # JSON cannot contain Infinity; use an out-of-range finite value instead.
    records = copy.deepcopy(records)
    for p in records:
        if p.get("latitude") == float("inf"):
            p["latitude"] = 999
    with client({"results": records}) as c:
        with pytest.raises((ValueError, ProviderError)):
            resolve_city("Granada, Spain", c)


def test_geocoding_timeout_and_redirect_are_not_hidden_as_a_city():
    def fail(req):
        raise httpx.ReadTimeout("private internal detail", request=req)

    with httpx.Client(transport=httpx.MockTransport(fail)) as c:
        with pytest.raises(ProviderError) as caught:
            resolve_city("Granada", c)
    assert "private" not in str(caught.value)
    with client({}, 302) as c:
        with pytest.raises(ProviderError):
            resolve_city("Granada", c)


def test_query_is_data_and_never_an_arbitrary_provider_url():
    def handler(req):
        assert req.url.host == "geocoding-api.open-meteo.com"
        return httpx.Response(200, json={"results": [CITY]})

    with httpx.Client(transport=httpx.MockTransport(handler)) as c:
        assert resolve_city("https://untrusted.example", c)["country_code"] == "ES"


def test_real_place_identity_coordinates_and_sources_are_used(planning_request):
    with client({"query": {"pages": PAGES}}) as c:
        places = discover_places(planning_request.details.destination, "history and palaces", "", c)
    assert any(p["name"] == "Alhambra" for p in places)
    assert not any("massacre" in p["name"].lower() or p["name"] == "Granada" for p in places)
    assert all(p["openingHours"] is None and not p["free"] for p in places)
    assert all(p["source"].startswith("https://en.wikipedia.org/?curid=") for p in places)


def test_written_exclusions_and_niche_interest_coverage_are_not_ignored(planning_request):
    with client({"query": {"pages": PAGES}}) as c:
        places = discover_places(
            planning_request.details.destination, "palaces and history", "no Alhambra", c
        )
    assert not any(p["name"] == "Alhambra" for p in places)
    with client({"query": {"pages": PAGES}}) as c:
        with pytest.raises(PlanningError, match="did not return suitable"):
            discover_places(planning_request.details.destination, "astronomy observatories", "", c)
    assert requested_tags("pottery, photography and local food")


def test_source_outage_and_bad_coordinates_preserve_the_request(planning_request):
    original = planning_request.model_dump()
    with client({}, 503) as c:
        with pytest.raises(ProviderError):
            discover_places(planning_request.details.destination, "history", "", c)
    assert planning_request.model_dump() == original
    bad = copy.deepcopy(PAGES[:1])
    bad[0]["coordinates"][0]["lat"] = 95
    with client({"query": {"pages": bad}}) as c:
        with pytest.raises(PlanningError):
            discover_places(planning_request.details.destination, "history", "", c)


def test_geographic_zones_do_not_repeat_an_alhambra_subsite_on_another_day(
    planning_request, monkeypatch
):
    with client({"query": {"pages": PAGES}}) as c:
        places = discover_places(planning_request.details.destination, "history and palaces", "", c)
    monkeypatch.setattr(
        "ai_service.discovery.discover_places", lambda *a, **k: copy.deepcopy(places)
    )
    before = planning_request.model_dump()
    plan = build_discovery_preview(planning_request)
    assert (
        plan["planning"]["method"] == "discovery"
        and plan["details"]["destination"]["country_code"] == "ES"
    )
    assert len(plan["days"]) == 3
    compound_days = []
    for n, day in enumerate(plan["days"]):
        mains = [a for a in day["activities"] if a["place"]]
        assert len(mains) <= 2
        if mains:
            assert day["activities"][0]["start_time"] == "10:15"
            assert any(a["activity_id"].startswith("break-") for a in day["activities"])
        if any(
            a["title"] in ["Alhambra", "Palace of Charles V", "Court of the Lions"] for a in mains
        ):
            compound_days.append(n)
    assert len(compound_days) == 1
    assert planning_request.model_dump() == before
    assert (
        plan["planning"]["preferences"]["interests_text"]
        == planning_request.preferences.interests_text
    )


def test_no_current_admission_price_is_invented_to_fit_zero_budget(planning_request, monkeypatch):
    with client({"query": {"pages": PAGES}}) as c:
        places = discover_places(planning_request.details.destination, "history", "", c)
    monkeypatch.setattr("ai_service.discovery.discover_places", lambda *a, **k: places)
    planning_request.details.budget_amount = "0.00"
    with pytest.raises(PlanningError):
        build_discovery_preview(planning_request)


def test_private_world_endpoints_still_require_the_service_token(planning_request):
    api = TestClient(create_app("world-private-test-service-token-with-more-than-32-characters"))
    assert api.post("/v1/destinations/resolve", json={"query": "Granada, Spain"}).status_code == 401
    assert (
        api.post("/v1/discover", json=planning_request.model_dump(mode="json")).status_code == 401
    )


@pytest.mark.parametrize(
    "query,expected",
    [
        ("Spain Granada", "Granada, Spain"),
        ("Granada Spain", "Granada, Spain"),
        ("Spain, Granada", "Granada, Spain"),
        ("I want to go to Spain Granada", "Granada, Spain"),
        ("India Jaipur", "Jaipur, India"),
        ("Mexico City", "Mexico City"),
    ],
)
def test_country_order_is_normalized_without_a_restricted_city_list(query, expected):
    assert normalize_city_query(query) == expected


def test_written_currencies_are_global_and_keep_zero_unit_precision(planning_request):
    from pydantic import ValidationError

    data = planning_request.model_dump()
    data["details"]["currency_code"] = "CAD"
    assert PlanningRequest.model_validate(data).details.currency_code == "CAD"
    data["details"]["currency_code"] = "KRW"
    data["details"]["budget_amount"] = "100.50"
    with pytest.raises(ValidationError):
        PlanningRequest.model_validate(data)
    data["details"]["budget_amount"] = "100.00"
    assert PlanningRequest.model_validate(data).details.currency_code == "KRW"


def test_city_region_country_uses_explicit_country_filter():
    def handler(req):
        assert req.url.params["name"] == "Granada, Andalusia"
        assert req.url.params["countryCode"] == "ES"
        return httpx.Response(200, json={"results": [CITY, {**CITY, "country_code": "NI"}]})

    with httpx.Client(transport=httpx.MockTransport(handler)) as c:
        assert resolve_city("Granada, Andalusia, Spain", c)["country_code"] == "ES"


def test_worldwide_text_removal_preserves_other_days_and_written_preferences(
    planning_request, monkeypatch
):
    from ai_service.edits import EditRequest, propose_edit

    with client({"query": {"pages": PAGES}}) as c:
        places = discover_places(planning_request.details.destination, "history", "", c)
    monkeypatch.setattr(
        "ai_service.discovery.discover_places", lambda *a, **k: copy.deepcopy(places)
    )
    monkeypatch.delenv("AI_EDITS_ENABLED", raising=False)
    plan = build_discovery_preview(planning_request)
    before = copy.deepcopy(plan)
    reply = propose_edit(EditRequest(plan=plan, day_number=1, message="In day 1 remove stop 1"))
    assert reply["kind"] == "proposal"
    assert reply["plan"]["days"][1:] == before["days"][1:]
    assert reply["plan"]["planning"]["preferences"] == before["planning"]["preferences"]
    assert len(reply["plan"]["days"][0]["activities"]) == len(before["days"][0]["activities"]) - 1
    assert plan == before


def test_explicit_world_place_candidates_are_refreshed_once_without_positive_interest_restriction(
    planning_request, monkeypatch
):
    from ai_service.catalog_edits import candidates
    from ai_service.edits import EditRequest

    with client({"query": {"pages": PAGES}}) as c:
        places = discover_places(planning_request.details.destination, "history", "", c)
    monkeypatch.setattr(
        "ai_service.discovery.discover_places", lambda *a, **k: copy.deepcopy(places)
    )
    body = EditRequest(
        plan=build_discovery_preview(planning_request), day_number=1, message="Add a named place"
    )
    calls = []

    def fresh(destination, interests, exclusion):
        calls.append((destination.city_name, interests, exclusion))
        return places

    monkeypatch.setattr("ai_service.discovery.discover_places", fresh)
    assert candidates(body) == places and candidates(body) == places
    assert calls == [("Granada", "", "shopping malls")]
