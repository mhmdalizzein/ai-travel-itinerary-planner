"""Builds ai_service/data/places-seed.json from Wikidata (CC0). Usage:
    python scripts/build_places_seed.py . ai_service/data/places-seed.json <scratch cache file>
Existing cities are kept; delete the file to rebuild everything."""

import json
import sys
import time
from pathlib import Path

import httpx

sys.path.insert(0, sys.argv[1])
from ai_service import discovery as d
from ai_service.geography import USER_AGENT

CITIES = {
    "Istanbul": (41.0082, 28.9784),
    "Paris": (48.8566, 2.3522),
    "London": (51.5074, -0.1278),
    "Rome": (41.8933, 12.4829),
    "Barcelona": (41.3874, 2.1686),
    "Madrid": (40.4168, -3.7038),
    "Lisbon": (38.7223, -9.1393),
    "Amsterdam": (52.3676, 4.9041),
    "Berlin": (52.52, 13.405),
    "Prague": (50.0755, 14.4378),
    "Vienna": (48.2082, 16.3738),
    "Budapest": (47.4979, 19.0402),
    "Athens": (37.9838, 23.7275),
    "Florence": (43.7696, 11.2558),
    "Venice": (45.4408, 12.3155),
    "Kyoto": (35.0116, 135.7681),
    "Tokyo": (35.6762, 139.6503),
    "Seoul": (37.5665, 126.978),
    "Bangkok": (13.7563, 100.5018),
    "Singapore": (1.2903, 103.852),
    "Dubai": (25.2048, 55.2708),
    "Cairo": (30.0444, 31.2357),
    "Marrakech": (31.6295, -7.9811),
    "New York": (40.7128, -74.006),
    "Mexico City": (19.4326, -99.1332),
    "Rio de Janeiro": (-22.9068, -43.1729),
    "Buenos Aires": (-34.6037, -58.3816),
    "Sydney": (-33.8688, 151.2093),
    "Beirut": (33.8938, 35.5018),
    "Granada": (37.1773, -3.5986),
    "Edinburgh": (55.9533, -3.1883),
    "Seville": (37.3891, -5.9845),
}
out = Path(sys.argv[2])
seed = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
for name, (lat, lon) in CITIES.items():
    key = d._cache_key((round(lat, 2), round(lon, 2)))
    if key in seed:
        continue
    d.CACHE_FILE = Path(sys.argv[3])  # keep the dev cache out of it
    d._KNOWN.clear()
    found = []
    for radius, links in ((7, 10), (4, 15)):
        q = d.SPARQL % {
            "lat": f"{lat:.5f}",
            "lon": f"{lon:.5f}",
            "radius": radius,
            "links": links,
            "types": " ".join(f"wd:{t}" for t in d.WIKIDATA_TYPES),
        }
        try:
            with httpx.Client(headers={"User-Agent": USER_AGENT}) as c:
                r = c.get(
                    "https://query.wikidata.org/sparql",
                    params={"query": q},
                    headers={"Accept": "application/sparql-results+json"},
                    timeout=90,
                )
            if r.status_code == 200:
                # Reuse the app's own row parsing through a one-shot transport.
                rows = r.json()
                with httpx.Client(
                    transport=httpx.MockTransport(lambda req: httpx.Response(200, json=rows))
                ) as m:
                    found = d.wikidata_places(lat, lon, m)
                if found:
                    break
        except Exception as e:
            print(name, radius, type(e).__name__, flush=True)
        time.sleep(2)
    print(name, len(found), flush=True)
    if found:
        seed[key] = {"city": name, "places": found}
        out.write_text(json.dumps(seed, ensure_ascii=False, indent=0), encoding="utf-8")
    time.sleep(2)
