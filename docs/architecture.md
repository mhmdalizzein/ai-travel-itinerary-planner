# Architecture

## Overview

```mermaid
flowchart TB
  subgraph Browser
    UI[React + TypeScript app<br/>frontend/src]
  end
  subgraph Server
    API[PHP API<br/>backend/]
    DB[(MySQL<br/>database/)]
    PY[Python planning service<br/>ai_service/]
  end
  UI -->|/api/... with session cookie and CSRF token| API
  API --> DB
  API -->|private, token-protected| PY
  PY --> SRC[Public sources: Wikidata, Wikipedia,<br/>OpenStreetMap, Open-Meteo, OSRM, Gemini Free]
```

## Building a trip, step by step

```mermaid
sequenceDiagram
  participant T as Traveller
  participant R as React app
  participant P as PHP API
  participant Y as Python service
  participant M as MySQL
  T->>R: Answers the five planning questions
  R->>P: POST /api/planning/jobs
  P->>P: Check session, CSRF and rate limit
  P->>Y: Start a private planning job
  Y->>Y: Find places → filter → group → check walks → assemble → validate
  R->>P: GET /api/planning/job (progress)
  P->>Y: Job status
  Y-->>R: Finished itinerary (through PHP)
  T->>R: Save
  R->>P: POST /api/trips/save
  P->>M: One transaction with a version check
```

## Frontend (`frontend/src`)

| Folder               | Contents                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `pages/`             | One file per screen: Home, Plan a trip, Itinerary, Costs, Flights, Hotels, Guides, My trips, Account, Settings, sign-in pages |
| `planner/`           | Trip model, map, chat, saving, offline copy, trip tools                                                                       |
| `components/`        | Shared pieces: header and footer, dialogs, avatar, icons                                                                      |
| `guides/`            | Ready-made trip guides and the continent map                                                                                  |
| `media/`             | City photos from the bundled set or Wikipedia                                                                                 |
| `data/`              | Bundled destination photos and credits                                                                                        |
| `api.ts`, `auth.tsx` | API client and sign-in state                                                                                                  |

Ready-made guides are JSON files in `frontend/public/guides/`, produced by `scripts/build-guides.mjs` through the same planning pipeline.

## Other folders

| Folder        | Contents                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `backend/`    | PHP API; see [backend and database](backend-and-database.md)                                                                       |
| `database/`   | Schema (`001_initial.sql`) and reference data: currencies, country names, curated places                                           |
| `ai_service/` | Python planning service and its tests (`ai_service/tests`)                                                                         |
| `scripts/`    | Starting the app (`dev.mjs`), the local database (`local_db.py`), free Gemini setup, checks, guide building and the demo recording |
| `tests/`      | Browser tests (Playwright, `tests/frontend`) and configuration tests (`tests/runtime`)                                             |

## Tests

- **Browser tests** (`npm test`, about 155): accounts, saving, isolation between accounts, CSRF, planning, chat changes, maps, layouts on phone and desktop.
- **Python tests** (about 400): planning, validation, multi-city trips, prices, chat changes.
- **Static checks:** TypeScript, PHP syntax, Python lint and formatting.
