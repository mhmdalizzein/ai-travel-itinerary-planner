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

## Free AI setup

Use a **Free-tier Google AI Studio project with billing disabled**, then run `npm run setup:gemini` and `npm run verify:gemini`. Restart the app after setup. Keys stay in the ignored `.env.ai.local` file and Python service; never paste them into chat. The app enforces free-only mode and has no paid fallback. See [free AI setup, limits and data terms](docs/free-ai-options.md). Without a key the labeled source preview remains usable.

## User flow

- **Home:** explore seven photographed destinations, understand the three-step process and try the editable Rome example. Start planning and destination cards lead to one planning page.
- **Plan a trip:** write any city/country and your interests, day style and exclusions; answer five categories with Next/Back, check the review table, then Build. The schedule preview opens automatically. The result uses one schedule/map workspace and text-only change proposals.
- **Current trip:** the first-day schedule table opens automatically after building. Switch preview days, see maps and directions, or ask for a reviewable change. Text edits support day-addressed removal, source-listed additions/replacements, less walking, times, names and the budget target. Review and apply each change; save privately when ready. Configured real AI interprets written preferences, builds a source-grounded checked-route itinerary, and proposes compound text changes. Activation and a real-account smoke test still require the private setup above.
- **My trips:** view your private saved trips, filter upcoming/past/drafts, search, sort, reopen and delete.
- **Account:** view your profile and sign out. Signing out clears this tab's unsaved working data. Saved trips remain in the database.
- **Help:** searchable step-by-step guides for planning, reading results, editing, maps, costs and saving, with direct links to the relevant screen.

Visitors can explore the example and plan a trip without signing in. Visitor work stays in memory until refresh; signing in carries that work into the account so it can be saved. My trips is shown only after sign-in. There are no shared demo credentials. Create your own account to save trips. Passwords are hashed by PHP; authentication uses server sessions and HTTP-only cookies. Trip ownership and save versions are checked by the API. A working draft uses account-scoped session storage to survive refresh; the trip history comes from the database, and there is no browser-storage management screen.

Ordinary builds resolve a written city/country through Open-Meteo/GeoNames and retrieve nearby physical places through Wikipedia GeoSearch. The Python scheduler filters written interests/exclusions, groups nearby stops, limits main activities to two or three and includes downtime. There is no seven-city destination allowlist. Coverage, hours, admission and travel certainty remain limited; missing information is displayed. The explicitly labeled Rome example uses the bundled 61-place catalog. See [written worldwide planning](docs/written-world-planning.md) for the current data path, honest limitations and demo.

Walking times begin as clearly labeled distance-based estimates. **Check walking routes** requests pedestrian-route estimates from the FOSSGIS OSRM service using OpenStreetMap data. Failed checks preserve the whole original plan. Editing a checked day's activities resets the route status. Route checking is optional. The embedded map loads when a daily workspace is opened on desktop, or when Show map is selected on mobile/tablet; it can be hidden. Home and the planning form make no map-tile or routing requests.

Live-provider adapters and structured-output validation are implemented and fixture-tested separately; they are not enabled in the public application. See [the live-provider checkpoint and activation checklist](docs/live-provider-boundary.md).

The real LLM build/edit path is implemented behind explicit server configuration; the free Gemini account connection still requires the private setup above. Live opening hours, live admission prices, bookings and currency conversion remain unconnected. Paid admission and meal costs remain unknown without a confirmed source. The editable Rome example uses illustrative places and prices. The embedded OpenStreetMap preview shows numbered stop order rather than road directions. Google Maps links open individual places, walking legs and the ordered pinned-stop route; long days are split into mobile-compatible route parts. Missing locations are identified and excluded from directions. Google Maps opens only after a link is selected. See [the UI/UX checkpoint](docs/ui-ux-next-session.md) and [planning design and demo](docs/itinerary-planning.md) for the data pipeline, constraints and future model integration.

See [text-only changes and flights](docs/text-edits-and-flights.md) for the current demo, eight supported operations, flight search and the pending real AI/live fare connections.

## Checks

```sh
npm run test:config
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
- `database` — relational schema, reference currencies/country names and example place catalog
- `scripts` — local startup and checks
- `tests/frontend` — model, browser, account-isolation and layout regressions

Database files, credentials, sessions and logs are ignored by Git. The build outputs `frontend/dist`; a deployment also needs the PHP API and MySQL on the same HTTPS origin. Static GitHub Pages cannot provide account authentication or database saves, so CI runs full application checks without publishing a static-only app.

## Presentation notes

[Frontend presentation notes](docs/Frontend%20presentation%20notes.pdf) describe the earlier 8 December implementation. For the current unified flow, Python backend, setup and demo, read [the planning service guide](docs/python-planning-service.md).

## Photos and place data

All destination photographs are served locally as compressed WebP, with smaller responsive versions. Author names, original files, licenses and crop notices are listed on the site's **Photo credits** page and in `frontend/src/data/photo-credits.json`. Place identities and coordinates were checked against Wikipedia/Wikidata source records on 9 December 2026. Neighborhood groupings, visit durations and exclusion tags are editorial planning choices, not live venue data.
