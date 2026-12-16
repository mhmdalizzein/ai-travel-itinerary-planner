from fastapi.testclient import TestClient

from ai_service.airports import airports_near, search_airports

TOKEN = "airport-private-test-service-token-with-more-than-32-characters"


def codes(items):
    return [a["code"] for a in items]


def test_cities_codes_and_names_find_the_right_airports():
    assert codes(search_airports("Beirut")) == ["BEY"]
    assert codes(search_airports("bey"))[0] == "BEY"
    assert set(codes(search_airports("Paris"))) >= {"CDG", "ORY"}
    assert codes(search_airports("Heathrow")) == ["LHR"]
    assert set(codes(search_airports("São Paulo"))) >= {"GRU", "CGH"}


def test_partial_words_and_noise_do_not_match():
    assert "SAL" not in codes(search_airports("rome"))  # "Romero" is not Rome
    assert search_airports("x") == []
    assert search_airports("<script>") == []


def test_cities_without_an_airport_get_the_nearest_real_ones():
    kyoto = airports_near(35.01, 135.77)
    assert "ITM" in codes(kyoto) and "KIX" in codes(kyoto)
    assert all(a["distance_km"] <= 150 for a in kyoto)
    assert codes(airports_near(34.12, 35.65))[0] == "BEY"  # Byblos
    assert airports_near(0.0, -160.0) == []  # open ocean


def test_airport_endpoints_need_the_service_token():
    import ai_service.app as app_module

    api = TestClient(app_module.create_app(TOKEN))
    headers = {"X-Service-Token": TOKEN}
    assert api.post("/v1/airports/search", json={"query": "Beirut"}).status_code == 401
    found = api.post("/v1/airports/search", json={"query": "Beirut"}, headers=headers).json()
    assert codes(found["airports"]) == ["BEY"] and found["source"] == "OurAirports"
    near = api.post("/v1/airports/near", json={"destination_id": 6}, headers=headers).json()
    assert set(codes(near["airports"])) >= {"FCO", "CIA"}
