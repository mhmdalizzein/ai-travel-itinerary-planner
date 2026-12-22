# Itinerary: travel planner

A web app that plans a whole trip from five questions. It produces day-by-day itineraries of real places, with walking routes, meals, hotels, flights and costs. Travellers change the plan by writing in a chat, and can save trips to a private account.

CSCI490 capstone · Mohammad Ali Zein

**Stack:** React + TypeScript (Vite) · PHP 8 · MySQL 8 · Python (FastAPI) · Gemini Free

## Features

- **Plan a trip:** five steps (where and when; budget and interests; pace and hotel; things to skip; review). The plan builds automatically and can span up to four cities.
- **Itinerary:** two or three main stops a day, meals at named places, walking routes on a map, weather, and costs per day.
- **Chat changes:** "make day 2 lighter", "swap the museum for a market". Every change is previewed, applied all at once, and can be undone.
- **Flights and hotels:** real flight fares and hotel prices from Google for your dates when available, hotel filters, and links to compare on the providers' sites.
- **Guides:** 35 ready-made trips, from a weekend in one city to a week across several countries.
- **Accounts:** email and password or Google sign-in, email confirmation, password reset, profile picture, private saved trips with read-only share links.
- **On the trip:** a Today view with what's next, things near you, and an offline copy.

## Run it locally

Requirements: Node.js 22.12+, PHP 8.2+ (with pdo_mysql and mbstring), MySQL 8.0.16+, Python 3.11+.

```sh
npm ci
npm run setup:gemini   # optional: free AI key, kept in a git-ignored file
npm run dev
```

Open http://127.0.0.1:5180. The launcher starts MySQL on port 33319, the PHP API on 8010, the Python service on 8020 and the app on 5180. Without an AI key, plans are still built, using the rule-based planner.

To use your own MySQL server, set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`, then run `php backend/bin/setup.php` once.

## Project structure

```
frontend/      React app (pages, planner, components, guides)
backend/       PHP API (public/ web root, src/ logic, bin/ setup and migrations)
database/      MySQL schema and reference data
ai_service/    Python planning service and its tests
scripts/       start-up, local database, AI setup, checks, guide builder
tests/         browser tests (Playwright) and configuration tests
docs/          architecture, backend and database, planning pipeline
```

## Documentation

- [Architecture](docs/architecture.md): how the parts fit together
- [Backend and database](docs/backend-and-database.md): API, security, schema and ER diagram
- [How itineraries are planned](docs/ai-planning.md): the planning pipeline and the AI's limits

## Checks

```sh
npm run typecheck      # TypeScript
npm run check:php      # PHP syntax
npm run check:ai       # Python lint and format
npm run test:ai        # Python tests
npm test               # browser tests (Playwright)
npm run build          # production build
```

## Data sources and credits

Places come from Wikidata and Wikipedia. Hotels and addresses come from OpenStreetMap, weather from Open-Meteo, walking routes from OSRM, and airports from OurAirports. Destination photos are credited in `frontend/src/data/photo-credits.json`. Prices shown as estimates are labelled as such. The app does not book or take payments.
