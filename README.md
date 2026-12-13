# Itinerary

A React, TypeScript, PHP, Python and MySQL application for planning trips and saving private itineraries.

## Required planning behavior

[Confirmed itinerary requirements](docs/itinerary-requirements.md) define the required AI/data pipeline, five clarifying answers, geographic grouping, activity limits, negative constraints and acceptance cases. Read these before implementing backend generation. Current behavior is documented separately below.

The [next-functions backlog](docs/next-functions.md) tracks accepted improvements, the estimated five-hour delivery plan and the latest continuation checkpoint.

## Start locally

This computer has the required tools installed. From this folder:

```sh
npm ci
npm run setup:ai
npm run dev
```

Open the address printed in the terminal, normally http://127.0.0.1:5180. The launcher starts the Python planning service, PHP API and frontend, and prepares the separate local MySQL instance on port 33319. It does not use the system MySQL data directory or the earlier project database. Press Ctrl+C to stop the web servers. To stop the local database separately, run `python scripts/local_db.py stop`.

On another computer, install Node.js 22.12+, PHP 8.2+ with pdo_mysql and mbstring, MySQL 8.0.16+, and Python 3.11+. To use an existing database server instead of the local helper, set DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD in the process environment; initialize an empty database with `php backend/bin/setup.php` first. For an existing installation, run `php backend/bin/migrate.php` with a database account that can ALTER tables.

## User flow

- **Home:** explore seven photographed destinations and complete the trip details and five travel-style answers in one form. Build directly, or inspect the editable Rome example.
- **Plan a trip:** use the same complete form. Outline review is optional; empty-day planning and the Rome example remain available.
- **Current trip:** edit daily activities, review the map and costs, and save the itinerary or unfinished draft to your account.
- **My trips:** view your private saved trips, filter upcoming/past/drafts, search, sort, reopen and delete.
- **Account:** view your profile and sign out. Signing out clears this tab's unsaved working data. Saved trips remain in the database.
- **Help:** explains planning, saving, estimates, maps and accounts.

Visitors can explore the example and plan a trip without signing in. Visitor work stays in memory until refresh; signing in carries that work into the account so it can be saved. My trips is shown only after sign-in. There are no shared demo credentials. Create your own account to save trips. Passwords are hashed by PHP; authentication uses server sessions and HTTP-only cookies. Trip ownership and save versions are checked by the API. A working draft uses account-scoped session storage to survive refresh; the trip history comes from the database, and there is no browser-storage management screen.

Suggested itineraries use a shared catalog of 61 source-linked places across seven cities. The Python preview planner, reached through the PHP API, groups each day by a named neighborhood, limits main activities to two or three, includes downtime, and applies start-time, walking and exclusion preferences. Zero-budget suggestions use free public-area visits; meals and extras still need estimates. The catalog covers up to three suggested days per city; remaining days stay open for manual planning.

Walking times begin as clearly labeled distance-based estimates. **Check walking routes** requests pedestrian-route estimates from the FOSSGIS OSRM service using OpenStreetMap data. Failed checks preserve the whole original plan. Editing a checked day's activities resets the route status. Routing is optional; no map or routing request is made on initial page load.

Live-provider adapters and structured-output validation are implemented and fixture-tested separately; they are not enabled in the public application. See [the live-provider checkpoint and activation checklist](docs/live-provider-boundary.md).

An LLM, live opening hours, live admission prices, bookings and currency conversion are not connected. Paid admission and meal costs remain unknown until edited. The editable Rome example uses illustrative places and prices. The optional map shows stop order rather than navigation directions. See [planning design and demo](docs/itinerary-planning.md) for the data pipeline, constraints and future model integration.

## Checks

```sh
npm run check:ai
npm run test:ai
npm run check:php
npm run typecheck
npm run format:check
npm test
npm run build
```

Playwright needs `npx playwright install chromium`, or an installed Chrome with PLAYWRIGHT_CHANNEL=chrome. Tests use separate web ports and private test session files. All regression suites remain enabled, with the earlier preview-mode cases updated to real account behavior.

## Structure

- `frontend/src/pages` — Home, account and trip screens
- `frontend/src/components` — navigation, controls and dialogs
- `frontend/src/planner` — itinerary model, editing, account saves and working state
- `ai_service` — private FastAPI planning service, strict request models and source-based preview scheduling
- `backend/public` — API web root
- `backend/src` — sessions, authentication, validation and transactional trip persistence
- `database` — ten-table relational schema and shared source-linked place catalog
- `scripts` — local startup and checks
- `tests/frontend` — model, browser, account-isolation and layout regressions

Database files, credentials, sessions and logs are ignored by Git. The build outputs `frontend/dist`; a deployment also needs the PHP API and MySQL on the same HTTPS origin. Static GitHub Pages cannot provide account authentication or database saves, so CI runs full application checks without publishing a static-only app.

## Presentation notes

[Frontend presentation notes](docs/Frontend%20presentation%20notes.pdf) describe the earlier 8 December implementation. For the current unified flow, Python backend, setup and demo, read [the planning service guide](docs/python-planning-service.md).

## Photos and place data

All destination photographs are served locally as compressed WebP, with smaller responsive versions. Author names, original files, licenses and crop notices are listed on the site's **Photo credits** page and in `frontend/src/data/photo-credits.json`. Place identities and coordinates were checked against Wikipedia/Wikidata source records on 9 December 2026. Neighborhood groupings, visit durations and exclusion tags are editorial planning choices, not live venue data.
