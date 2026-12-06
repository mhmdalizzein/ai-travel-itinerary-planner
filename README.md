# AI Travel Itinerary Planner

A travel planner for organizing a city's daily schedule and estimated costs.

**[Open the website](https://mhmdalizzein.github.io/ai-travel-itinerary-planner/)** · [Frontend completion report](docs/frontend-completion-report.md) · [Architecture](docs/architecture.md)

This is the repository for the full project. The current release completes its frontend milestone. PHP/MySQL integration, online accounts, AI generation and cloud saves belong to later backend work in this same repository.

## What you can do

- Start a trip for any city in the catalog, with 1–30 inclusive days, one traveler, interests and a budget.
- Review the details, then create editable days. Unfinished trips can be saved as drafts.
- Add, edit, remove, reorder and rename activities and days. Schedule checks prevent overlaps and insufficient known travel gaps. Undo restores the latest day change.
- Open a real map on demand, select numbered stops and follow the matching schedule. Places without coordinates remain in the schedule.
- Review derived day, category and trip costs; edit the budget; distinguish unknown estimates from free activities; inspect every cost row.
- Save, find, sort, reopen and remove browser copies. Download an itinerary as text or back up and restore saved trips as JSON.
- Resume work after refresh in the same tab. Confirmation protects work before replacement or clearing; version checks protect against overwriting another tab's newer saved copy.

Sign in and Create account are visible entry points. Choosing guest access needs no name, email or password. The interface has no invented traveler profile or global preview banner. Example labels appear beside the Rome example, where they explain the source of the content.

![Itinerary overview](docs/images/itinerary.png)

## Try it

Choose **Start planning** to open sign-in and account creation. Select **Continue as guest** if you do not want an account. Guest entry continues to your chosen task, including the Rome example, trip details or saved trips.

The approved example is Rome, 12–14 April 2027, one traveler, EUR 200 budget. Its initial estimate is **EUR 165**. On Day 1, replace gelato with coffee, add the Largo Argentina exterior visit, then confirm removal of the evening walk. The estimate becomes **EUR 162**, leaving **EUR 38**. Activities total EUR 62, food EUR 85 and local travel EUR 15. Every view derives these amounts from the same activity cost rows.

![Budget on a phone](docs/images/budget-mobile.png)

## Storage and service boundaries

Working details and the open itinerary use this tab's session storage. Saved copies use local storage in this browser, on this device. Leaving guest mode clears working details and retains saved copies. Clearing browser data removes those saved copies; download a backup to keep them elsewhere. Anyone using the same browser can open them. Storage failures preserve the open work and show a recovery message.

New custom trips start with empty days. The frontend does **not** generate places using AI, book activities, convert currencies or save to a server. The Rome example uses illustrative prices, timings and locations. Check current opening hours, prices, access and travel times before travelling.

The optional map uses Leaflet and OpenStreetMap tiles, with visible attribution. Its connecting line shows stop order, not navigation directions. It needs a network connection after choosing **Show map**. The schedule remains usable if the map fails. See [map credits](frontend/public/licenses/leaflet.txt) and the [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/).

## Pages

Home, guest access, workspace, trip details, review, preparation/retry, itinerary overview, daily schedule/map, day editing and activity dialog, budget/ledger, saved trips, browser storage/backups, help, and missing-page states. Sign-in and registration forms are visible from the header. Each includes a separate Continue as guest option. The public static release clearly explains that online account submission needs the server connection; the forms never fabricate a successful login.

## Run locally

Use Node 22.12+ and npm (Node 24 is used in CI).

```bash
npm ci
npm run dev
```

`npm run dev` opens the frontend automatically at `http://127.0.0.1:5180/`, or the next available port if another server is using it. Keep the terminal running; press Ctrl+C to stop it.

To check and build:

```bash
npm run typecheck
npm run format:check
npx playwright install chromium
npm test
npm run build
npm run preview
```

On Windows with Chrome installed, set `$env:PLAYWRIGHT_CHANNEL='chrome'` before `npm test`.

The standalone suite contains **56 checks**, including accessibility scans of 15 pages/states and the activity editor at phone and desktop sizes. It covers the approved cost regression, custom drafts, 30-day and leap-year dates, yen and zero budgets, schedule conflicts, map selection/failure, keyboard focus, backups, damaged/blocked storage, stale tabs, and responsive layouts from 320px to 1440px. Automated map tests intercept tile requests; they do not fetch community map tiles.

## Repository structure

```text
frontend/src/pages/        Screens and user journeys
frontend/src/planner/      Shared plan, costs, storage and map components
frontend/src/demo/         Catalog and labeled Rome fixture
frontend/src/api.ts        Demo/live transport boundary
tests/frontend/           Browser and model checks
docs/                     Reports, architecture and screenshots
.github/workflows/        Checks, build and GitHub Pages deployment
```

The later backend belongs in `backend/` and migrations in `database/` here. Browser guest IDs and fixture place IDs must never be trusted as authenticated server IDs. The existing destination/day/activity/place/cost/interest/currency relationships are retained; no separate balance model or alternate database is introduced.

GitHub Actions checks the frontend, builds with `/ai-travel-itinerary-planner/` as the asset base, then deploys `frontend/dist`. Hash routing supports nested screens and refreshes on static hosting. No backend files or private credentials are published.
