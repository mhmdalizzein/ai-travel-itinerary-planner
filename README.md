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

- **Home:** a destination search ("Where are you going?") and idea chips lead straight into planning with the place filled in. Signed-in travellers see their open and next trips; the page explains what every plan includes and answers common questions (`/#questions`).
- **Plan a trip:** five steps with Next/Back: where and when; budget and written interests; how the days should feel and where you are staying (optional); things to skip; review. Build opens the itinerary automatically. "+ Add another city" makes it a multi-city trip (up to four cities, each with its days): every city is planned through the same pipeline, and the first day in each new city checks out, travels (an estimated train, coach or flight time, nothing booked) and checks in at that city's hotel.
- **Itinerary:** two or three main stops a day (as the requirements set), breakfast, lunch and dinner at named places, an optional evening walk to a nearby square or viewpoint, free time at a realistic hour, walking legs and, from a hotel, bus/train/taxi estimates for long ways. Each day shows a map, Google Maps links and the weather (forecast, or the same date last year, labelled). Changes are made by writing them in the chat; each change is previewed before it is applied, and can be undone. Writing "I'm staying at ..." moves every day's start to that hotel.
- **Before you go:** Flights (airports near the destination, compare current prices on Kayak and Skyscanner with dates and travellers filled in) and Hotels (the best area for the plan, three real OpenStreetMap hotels picked for the trip's budget, and Booking.com, Google Hotels and Airbnb searches). "Start my days here" sets a picked hotel as the starting point.
- **Guides:** ready-made trips (for example "3 days in Tokyo") built by our own pipeline from real places with checked walks, never copied from other sites. Filter by city and length, read the whole plan, then "Use this trip" asks your departure city and first day and opens it as your own trip to change and save. Rebuild or add guides with `node scripts/build-guides.mjs [slug]` while the app runs.
- **Today (Live Trip Mode):** while a trip is on, a Today tab shows the time in the destination, today's forecast, what is on now, the next stop with a leave-by countdown and walking directions from where you are (also back to the hotel), today's stops crossed off as they pass, and quick changes (tired, raining, cheaper) that open the chat on today's day. Home's Today card opens it. **Near you** finds the closest coffee, food, pharmacy, toilets, cash machine or shop from OpenStreetMap; the location is asked for only when a button is pressed and used for that one search.
- **Offline and install:** "Keep offline" (itinerary tools) keeps one trip in the browser. Without a connection the app opens that copy read-only (with today's now/next) instead of an error. The copy is removed by the same button or by signing out. Production builds register a service worker (`frontend/public/sw.js`) that caches only the app files, never API answers. The app has a manifest and icons, so phones can add it to the home screen.
- **Packing:** a list from the weather and the plans, with ticks kept per trip; with Gemini configured it adds a few suggestions.
- **Saved trips (sign-in):** private saves with versions, My trips, read-only share links that hide private notes, calendar export, print/PDF, and "Good fit" / "Not for me" ratings on each stop (see [stop ratings](docs/stop-ratings.md)).
- **Accounts:** email and password with password reset by emailed one-time link; new accounts get an email-confirmation link (48 hours, one use) and a reminder banner with "Send a new link" until it is opened (nothing is blocked; Google sign-in and password resets count as confirmed); Google sign-in when a client ID is configured.

Visitors can plan without signing in; their work stays in this tab until refresh, and signing in carries it into the account. Passwords are hashed; sessions use HTTP-only cookies and CSRF checks; trip ownership and versions are checked by the API.

### Where the data comes from

- **Places:** well-known visitable places from Wikidata (castles, palaces, museums, temples, parks, markets...), ranked by how widely they are documented. Popular cities ship as a built-in list (`ai_service/data/places-seed.json`), other cities are looked up live and remembered for 30 days, and Wikipedia GeoSearch is the fallback. Opening hours and admission are not verified; the app says so.
- **Cities and weather:** Open-Meteo geocoding, forecast and archive.
- **Hotels and addresses:** OpenStreetMap (Nominatim), at most one request a second.
- **Walking routes:** FOSSGIS OSRM foot routing. In-app times are estimates unless marked as checked; transit times are rough door-to-door estimates, not timetables.
- **Airports:** OurAirports (bundled).
- **AI:** Gemini Free only (see above). Without a key, builds and edits use the rule-based planner and text parser; nothing is presented as AI output.

Not connected: live fares or hotel prices in the app (the price links open the providers' own live searches), bookings or payments, live opening hours, and model training. The Rome example uses illustrative places and prices.

See [written worldwide planning](docs/written-world-planning.md), [text-only changes and flights](docs/text-edits-and-flights.md), [free AI options](docs/free-ai-options.md) and [the demo guide](docs/demo-guide.md).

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

All destination photographs are served locally as compressed WebP, with smaller responsive versions. Author names, original files, licenses and crop notices are kept in `frontend/src/data/photo-credits.json`; each CC BY / BY-SA photo shows its photographer and license as hover text. Place identities and coordinates were checked against Wikipedia/Wikidata source records on 9 December 2026. Neighborhood groupings, visit durations and exclusion tags are editorial planning choices, not live venue data.
