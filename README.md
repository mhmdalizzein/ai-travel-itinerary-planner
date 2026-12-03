# AI Travel Itinerary Planner

A travel planner built around a city, a few dates, and the things you enjoy.

This repository is the home for the **full project**. The current milestone is a standalone **frontend preview**, with all source under `frontend/`. Backend and database integration will be added here in later milestones.

**Live preview:** [mhmdalizzein.github.io/ai-travel-itinerary-planner](https://mhmdalizzein.github.io/ai-travel-itinerary-planner/)

## Try the walkthrough

1. Choose **Start planning**, then **Continue as Maya**.
2. In the workspace, choose **Explore the Rome example**.
3. Review the trip details and choose **Preview this itinerary**.
4. Open Day 1 and choose **Edit this day**.
5. Replace gelato with coffee, add the Largo Argentina exterior visit, and remove the evening walk.
6. Open **Budget estimate**, save the trip, and reopen it from **My trips**.

The example follows the approved storyboard: Rome, 12–14 April 2027, one traveler, and a EUR 200 budget. The initial estimate is **EUR 165**. The edits bring it to **EUR 162**, leaving **EUR 38**. Edited category totals are activities EUR 62, food EUR 85, local travel EUR 15.

![Itinerary overview](docs/images/itinerary.png)

## Current pages

- Home
- Sign-in and create-profile forms
- Workspace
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

Demo profiles are not real accounts. Passwords entered in the demo forms are neither saved nor sent to a server. Use **Continue as Maya** to avoid entering any personal details.

Saved demo trips use this browser's local storage, scoped to the selected demo profile. They are not private server records. Clearing browser data removes them. Unsaved plans are held in memory and can be lost on refresh; save a local copy before reloading. An unknown price remains separate from the known subtotal, while 0 means a component is known to be free.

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

The tests cover the storyboard totals, schedule and travel-gap checks, edits, unknown prices, failed loading/retry, storage failures, save/reload/reopen, static hash routing, keyboard interactions, and mobile layouts. They start only a frontend server. There is no backend dependency in this repository's test setup.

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

The demo adapter is enabled by the tracked `frontend/.env.demo`, which contains only a public mode flag. The API client retains a live transport for later integration, but the public preview does not call it. Switch and verify that transport only when actual backend endpoints are available. Frontend demo identity and sample place identifiers must never be used as server authorization or trusted database IDs.

## Deployment

The GitHub Actions workflow runs frontend checks and browser tests, builds with `/ai-travel-itinerary-planner/` as the Vite base path, and deploys `frontend/dist` to GitHub Pages. Hash routing keeps nested screens and refreshes compatible with static hosting. No backend code or credentials are deployed.
