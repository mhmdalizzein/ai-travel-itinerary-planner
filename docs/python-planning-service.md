# Python planning service checkpoint

Implemented 13 December 2026. This is a working catalog-preview backend and a private service boundary; live Places/LLM generation and model training are not connected.

## Run and demonstrate

```sh
npm ci
npm run setup:ai
npm run dev
```

Python 3.11+ is required. Setup creates an isolated `.venv` and installs pinned dependencies from `ai_service/requirements.txt`. Normal development startup performs no package downloads. Open the printed frontend URL, normally http://127.0.0.1:5180/.

Open Plan a trip from Home or the navigation, then fill destination/dates/budget and the five personalization answers, or use the Rome example to prefill the form. Choose **Build itinerary**. The result opens directly; the separate outline review and preferences routes remain optional compatibility paths. Fixed traveler-count labels have been removed. A guest's trip is not saved; once signed in, the trip saves itself after each change.

## Actual request path

React -> same-origin `POST /api/planning/preview` -> PHP validation/CSRF/rate limit -> private Python `POST /v1/preview` -> PHP validates the returned itinerary -> React working plan -> existing explicit MySQL save.

PHP resolves destination, dates, currency, budget and interests against its own catalog. Client-supplied city names or owner IDs cannot override those records. Python's Pydantic models reject unknown fields, unsupported preferences, invalid date counts and inconsistent interests. The service accepts no client-supplied candidate places.

Python reads the shared source-linked catalog, filters exclusions and zero-budget paid stops, ranks neighborhoods by interests, and orders nearby stops using coordinates. Pairwise distance bounds keep an area's route compact. It enforces the selected two/three main-stop cap, earliest start, rest time, buffers and an 18:30 finish. Route times in this preview are explicitly unverified estimates. Extra dates beyond catalog coverage stay visibly open rather than receiving invented places.

The PHP response passes the same itinerary business checks used for saving: dates, costs, activity ordering, valid coordinates and sufficient travel gaps. React also validates the returned structure. A failure retains inputs and the existing plan. A changed open plan cannot be overwritten by a stale response. Visitors remain memory-only; authenticated working drafts now also preserve the four additional preference answers across refresh and account entry.

## Private service and operations

- The Python service binds only to `127.0.0.1`. The browser uses PHP; no browser CORS bypass or service token is exposed.
- Development uses a random private token in ignored `backend/storage/planner-PORT.token`. Production must explicitly configure `APP_ENV=production`, a strong `AI_SERVICE_TOKEN` and the matching PHP service port. Do not use development token-file behavior as production configuration.
- Standard frontend/PHP/Python ports: 5180/8010/8020. Tests: 5175/8011/8021. Preview: 5181/8012/8022. The launcher owns and stops its child processes; test tokens and storage are separate from normal development.
- `GET /api/planning/status` reports catalog preview available, live generation false and training false. It does not expose keys or the private service token.
- PHP caps input/response sizes and applies CSRF and a per-IP planning rate limit. The private bridge has fixed loopback destinations, request timeouts and sanitized errors. It never proxies an arbitrary caller-supplied URL.
- The service API does not create accounts, issue user sessions or write trip ownership records. PHP/MySQL remain authoritative for private history and persistence.

## Verification

```sh
npm run check:ai
npm run test:ai
npm run check:php
npm run typecheck
npm run format:check
npm test
npm run build
```

Python tests cover all seven cities across pace/start/walking combinations, source IDs, daily limits, downtime, coordinate bounds, exclusions, zero budgets, extra dates, strict invalid inputs and private-service authentication. Browser coverage includes the real PHP/Python request path, no forced review redirect, preference preservation through registration/refresh, failed generation retaining the previous plan, CSRF/forged input rejection, account save/reopen, accessibility and responsive layouts.

## Tested live-provider preparation

Google Places/Routes and OpenAI Responses adapters, transient evidence schemas and independent schedule validation are implemented and fixture-tested. They remain disconnected from the public endpoint; no provider requests or training were performed. The full Python suite now has 84 passing cases. Read [the live-provider boundary](live-provider-boundary.md) for exact coverage, known gaps and the ordered activation checklist.

## Next implementation block

Configure provider access and permitted API spending; connect the tested adapters through a live clustering/routing orchestrator and source-specific handling rules; resolve validated structured output into editable plans; verify real provider responses and failures. Provider content retention, attribution and map-display requirements must be accounted for before enabling a live provider. Do not silently relabel this catalog-preview endpoint as live AI. Model training remains a separate dataset/evaluation decision.
