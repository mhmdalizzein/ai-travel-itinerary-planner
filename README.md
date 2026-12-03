# AI Travel Itinerary Planner

A travel planner built around a city, a few dates, and the things you enjoy.

This repository is the home for the **full project**. The current milestone is a working **frontend**, with source under `frontend/` and browser-local sample itinerary flows. Backend and database integration will be added here in later milestones.

**Website:** [mhmdalizzein.github.io/ai-travel-itinerary-planner](https://mhmdalizzein.github.io/ai-travel-itinerary-planner/)

## Try the walkthrough

1. Choose **Explore the Rome example** on the homepage. Guest access opens automatically; no account or personal details are needed.
2. Alternatively, **Start planning** opens a blank trip-details form directly. **Sign in → Continue as guest** opens your travel workspace.
3. Review the trip details and choose **Preview this itinerary**.
4. Open Day 1 and choose **Edit this day**.
5. Replace gelato with coffee, add the Largo Argentina exterior visit, and remove the evening walk.
6. Open **Budget estimate**, save the trip, and reopen it from **My trips**.

The example follows the approved storyboard: Rome, 12–14 April 2027, one traveler, and a EUR 200 budget. The initial estimate is **EUR 165**. The edits bring it to **EUR 162**, leaving **EUR 38**. Edited category totals are activities EUR 62, food EUR 85, local travel EUR 15.

![Homepage with interactive sample itinerary](docs/images/home.png)

## Current focus: Part 2 — Trip creation

Frontend improvements are delivered in focused parts. **Parts 1 and 2 are implemented:** homepage/navigation/guest entry, followed by trip creation and review. The homepage, form, review, and itinerary use the project's shared data and validation rules.

The trip form now has a live outline, a compact mobile summary, currency-specific guidance, calendar limits, and a rounded daily spending guide. The review links back to individual fields without losing the rest of the draft. Replacing details with the Rome example, clearing details, and replacing an open unsaved itinerary require confirmation.

Guest mode needs no name, email, or password, and there is no top preview banner. Account sign-in is clearly marked as unavailable in this static milestone. The itinerary, daily plan, editing, budget, and saved-trip screens remain available; their focused design passes are later parts. See the [Part 2 report](docs/part-2-report.md) and [frontend roadmap](docs/frontend-roadmap.md).

![Trip creation with its live outline](docs/images/trip-details-desktop.png)

## Current pages

- Home
- Guest access from the sign-in/account routes
- Guest workspace
- Trip details and validation
- Trip review
- Loading and retry states
- Itinerary overview
- Daily schedule and interactive map sketch
- Activity editing: add, remove, replace, reorder, and change estimates
- Budget summary with category/day totals and unknown-price handling
- Saved trips: save, reopen, and remove local copies

The interface uses a neutral palette, system fonts, and plain CSS. It adapts to desktop and mobile widths, and uses native labels, buttons, checkboxes, and visible keyboard focus.

## What the preview does

This is frontend work for review. **No PHP, database, AI service, or Maps service is required to run it.** Sample prices, timings, and coordinates are illustrative. The map is a schematic, not live navigation. Opening hours, availability, and booking prices are unverified.

Guest access is browser-local. The public frontend does not present working account forms, collect credentials, or claim server authentication. **Continue as guest** opens the workspace without inventing a traveler identity.

Saved trips use this browser's guest local storage. Anyone using the same browser on this device can reopen them; they are not private server records. Leaving guest mode keeps saved copies and clears unsaved work after a confirmation. Clearing browser data removes saved copies. Unsaved plans are held in memory and can be lost on refresh; save a local copy before reloading. If storage is blocked, exploration still works and a failed save preserves the open plan. An unknown price remains separate from the known subtotal, while 0 means a component is known to be free.

The preview itinerary is the three-day Rome example in EUR. Other valid trip details can be reviewed, but choosing **Explore the Rome example** switches explicitly to that sample rather than pretending to generate a different destination or convert currencies.

## Run locally

Use Node 22.12+ (Node 24 tested) and npm.

```bash
npm ci
npm run dev
```

Open the printed localhost address. No API key is needed. To build the same static preview used by GitHub Pages:

```bash
npm run build
npm run preview
```

From the `frontend/` directory, `npm run dev` and `npm run build` also launch/build the standalone demo.

## Checks

```bash
npm run typecheck
npm run format:check
npx playwright install chromium
npm test
```

If Chrome is already installed on Windows, set `$env:PLAYWRIGHT_CHANNEL='chrome'` before `npm test` to use it instead of downloading Chromium.

The 33 checks cover seven guest/homepage journeys, nine trip-creation journeys, ten itinerary journeys, and seven model checks. They include exact budget values and daily rounding, edit-link focus, leap years and date limits, yen and zero budgets, draft protection, the storyboard totals, loading/retry, storage failures, save/reload/reopen, static hash routing, keyboard interactions, and layouts from 320px to 1440px. They start only a frontend server. There is no backend dependency in this repository's test setup.

## Structure and future integration

```text
ai-travel-itinerary-planner/
├── frontend/
│   ├── src/pages/       Screens and user journeys
│   ├── src/planner/     Typed itinerary model, calculations, and browser storage
│   ├── src/demo/        Labeled sample data and the frontend demo adapter
│   └── src/api.ts       API boundary for later backend integration
├── tests/frontend/     Browser journeys and model checks
├── docs/               Screenshots and architecture notes
└── .github/workflows/  Frontend checks and GitHub Pages deployment
```

The later backend belongs in `backend/` and its schema/migrations in `database/` within **this same repository**. Those folders are not published placeholders in this milestone. The model retains the project's destination, trip-day, activity, cost-category, interest, and currency concepts so those pieces can connect later.

The demo adapter is enabled by the tracked `frontend/.env.demo`, which contains only a public mode flag. The API client retains a live transport for later integration, but the public frontend does not call it. Switch and verify that transport only when actual backend endpoints are available. The guest storage namespace and sample place identifiers must never be used as server authorization or trusted database IDs.

## Deployment

The GitHub Actions workflow uses the named Ubuntu 24.04 runner, runs frontend checks and browser tests, builds with `/ai-travel-itinerary-planner/` as the Vite base path, and deploys `frontend/dist` to GitHub Pages. Browser installation and jobs have bounded durations. Hash routing keeps nested screens and refreshes compatible with static hosting. No backend code or credentials are deployed.
