# Itinerary

A React, TypeScript, PHP and MySQL application for planning trips and saving private itineraries.

## Start locally

This computer has the required tools installed. From this folder:

```sh
npm ci
npm run dev
```

Open the address printed in the terminal, normally http://127.0.0.1:5180. The launcher starts the PHP API and frontend, and prepares the separate local MySQL instance on port 33319. It does not use the system MySQL data directory or the earlier project database. Press Ctrl+C to stop the web servers. To stop the local database separately, run `python scripts/local_db.py stop`.

On another computer, install Node.js 22.12+, PHP 8.2+ with pdo_mysql and mbstring, MySQL 8.0.16+, and Python 3.10+. To use an existing database server instead of the local helper, set DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD in the process environment; initialize an empty database with `php backend/bin/setup.php` first.

## User flow

- **Home:** choose a city and dates, browse supported destinations, or inspect the Rome example preview.
- **Plan a trip:** set budget and interests, review the outline, and create the itinerary.
- **Current trip:** edit daily activities, review the map and costs, and save the itinerary or unfinished draft to your account.
- **My trips:** view your private saved trips, filter upcoming/past/drafts, search, sort, reopen and delete.
- **Account:** view your profile and sign out. Signing out clears this tab's unsaved working data. Saved trips remain in the database.
- **Help:** explains planning, saving, estimates, maps and accounts.

Visitors can explore the example and plan a trip without signing in. Visitor work stays in memory until refresh; signing in carries that work into the account so it can be saved. My trips is shown only after sign-in. There are no shared demo credentials. Create your own account to save trips. Passwords are hashed by PHP; authentication uses server sessions and HTTP-only cookies. Trip ownership and save versions are checked by the API. A working draft uses account-scoped session storage to survive refresh; the trip history comes from the database, and there is no browser-storage management screen.

New itineraries start with empty days. The editable Rome example uses illustrative places and prices. AI generation, travel bookings, live prices and currency conversion are not connected. The optional map shows stop order rather than navigation directions.

## Checks

```sh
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
- `backend/public` — API web root
- `backend/src` — sessions, authentication, validation and transactional trip persistence
- `database` — ten-table relational schema and shared catalog data
- `scripts` — local startup and checks
- `tests/frontend` — model, browser, account-isolation and layout regressions

Database files, credentials, sessions and logs are ignored by Git. The build outputs `frontend/dist`; a deployment also needs the PHP API and MySQL on the same HTTPS origin. Static GitHub Pages cannot provide account authentication or database saves, so CI runs full application checks without publishing a static-only app.

## Presentation notes

[Frontend presentation notes](docs/Frontend%20presentation%20notes.pdf) cover the technologies, user flow, implemented changes, demo steps, and practice questions.
