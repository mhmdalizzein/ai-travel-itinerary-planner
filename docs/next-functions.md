# Next functions and delivery checkpoints

Recorded at the project owner's request on 13 December 2026. These six improvements are accepted backlog items for future implementation, not claims of completed features. Follow [the mandatory itinerary requirements](itinerary-requirements.md) throughout. Implementation progress is recorded in the latest checkpoint below.

## Accepted functions

- [x] **F1 - Unified planning flow.** One coherent form for destination, dates, budget and the five personalization answers. Reuse known answers, remove duplicate entry and redundant review screens, and remove fixed traveler-count filler. Generate, edit and save without losing inputs. Preserve public exploration and authenticated private history.
- [ ] **F2 - Trustworthy generation.** Retrieve source-backed places and available current hours, retain permitted source identifiers/check times, filter constraints, cluster by proximity, check route legs before LLM assembly, and validate on the server. Display sources, freshness and missing information. Preserve the last usable plan on failure. Do not present the existing bundled catalog as live retrieval.
- [ ] **F3 - Explainable personalization.** Explain briefly why each chosen stop fits the supplied interests, pace, budget information and route. Explanations must agree with the actual inputs and source records. Do not invent personal history or call a partially priced trip confirmed within budget.
- [ ] **F4 - Targeted itinerary changes.** Support requests such as "make today cheaper", "less walking", and "replace this closed attraction". Change only the requested scope, preserve the rest of the itinerary and manual edits, refresh affected source/route data as needed, and revalidate timings, costs and constraints before applying. Offer a reviewable proposed change and retain the original on failure.
- [ ] **F5 - Demonstrable learning.** Collect explicit ratings/preferences and appropriate feedback data within account boundaries. Define a baseline, useful features and held-out evaluation before training a recommendation model; record model versions and measured results before replacing a working model. Data availability determines feasibility. Preference memory, fresh retrieval and LLM-weight training are distinct. The academic requirement to train a model ourselves remains to be clarified; prioritize this item earlier if that is mandatory. Do not claim continuous learning from a static catalog or from merely saving answers.
- [ ] **F6 - Polished, reproducible demonstration.** Prove a three-day Rome journey through real generation, editing, consistent budget calculations, sign-in, save/reopen and failure recovery. Verify mobile and desktop layouts. Provide an accurate short demo guide. Expand destinations after the same complete flow is reliable.

## First delivery target

A tested three-day Rome trip using real source retrieval and a connected LLM, with geographic grouping, no more than two or three main activities per day, downtime, negative constraints, checked travel legs, editable results and private save/reopen. This establishes the full vertical flow. It is not a promise to finish every accepted item or train a useful model within one usage window.

The existing React frontend, PHP/MySQL sessions and transactional private trip saves remain the foundation. Python is allowed for the AI service. A Python/FastAPI planning service is the proposed addition; avoid rewriting working account and persistence code solely to change languages.

## Estimated five-hour implementation allocation

These are work estimates, not a guaranteed conversion of Codex's five-hour usage allowance into available coding time. Weekly and short-window allowances are shared across the account.

| Block | Estimate | Concrete checkpoint |
| --- | ---: | --- |
| 1. Planning entry | 40 min | F1: one coherent input flow, no fixed traveler filler, inputs preserved. |
| 2. Python service foundation | 35 min | Typed request/response boundary, server-only credentials, safe connection to the existing PHP application and startup instructions. |
| 3. Places, grouping and routing | 65 min | F2: Rome candidates from real sources, exclusions applied, compact daily groups and provider-backed route legs with provenance. |
| 4. LLM generation and validation | 60 min | Structured itinerary from supplied place IDs only; schedule, route, opening-hour and budget-uncertainty checks; failure retains inputs/plan. |
| 5. Frontend integration | 40 min | Editable generated plan, concise F3 explanations and existing account save/reopen working together. |
| 6. Verification and delivery | 60 min | Relevant end-to-end/failure tests, mobile/desktop review, demo notes and GitHub sync. Reserve about 20 minutes inside this block for unexpected fixes. |
| **Total** | **300 min** | **A working end-to-end slice before broadening scope.** |

Reassess estimates after each checkpoint. If providers, validation or integration take longer, reduce destination breadth and optional interface work while retaining required checks. A completed, tested slice is more useful than several disconnected scaffolds.

## Later blocks and dependencies

1. Extend F2/F3 from Rome to other destinations, applying the same acceptance checks rather than maintaining separate demo-only logic.
2. Deliver F4's scoped edits with regression tests that prove unrelated days and user edits remain unchanged.
3. Add explicit feedback capture for F5, then train/evaluate only when a suitable labeled dataset and the academic requirement are established. Training a recommendation model does not mean training the language model itself.
4. Refine F6 presentation and documentation around the actual delivered features; leave uncertain data visibly uncertain.

Before the live integration block, confirm configured provider credentials, permitted API spending and usable source coverage. Do not commit credentials. Use available time for independent UI/contracts/validation work if a provider prerequisite is missing, and record exactly what remains blocked. Do not silently replace a missing live provider with a fake successful result.

## Working method to conserve limited sessions

- Read this backlog, the requirements and the latest checkpoint first; inspect existing code before rebuilding something already implemented.
- Work in coherent blocks with a concrete verified result. Keep the last working application intact and use focused tests during development. Run the appropriate complete checks at integration boundaries; do not repeatedly run the full browser suite for documentation-only edits.
- After a meaningful block, commit the result and record what changed, what was verified, the exact next task, open dependencies and any known failure. Sync GitHub within the owner's existing authorization.
- Near a usage boundary, finish or safely checkpoint the current change rather than starting a large new feature. Resume from the recorded checkpoint instead of reconstructing the entire chat.
- Keep progress messages brief and useful. Avoid repeated cosmetic redesigns or unrelated dependencies while the core AI flow is unfinished.

## Latest checkpoint

13 December 2026 - unified planning, Python backend and tested live-provider boundary.

- **Delivered application:** F1's one-page planning form, preserved personalization through sign-in/refresh, destination cards linked to that same form, fixed traveler filler removed, direct React -> PHP -> private Python -> PHP-validated editable preview. Existing accounts and transactional owner-scoped saves remain working. Preview sources, costs and route uncertainty remain labeled.
- **First published checkpoint:** commit `0f1ceca3ddc8ee4442fb2b78ddb574d9a03b891a`; GitHub Actions run `49103599443` succeeded. All 88 browser/model cases, 27 Python cases, lint/format, PHP syntax, TypeScript and production build passed.
- **Second block:** Google Places Text Search, Google Routes WALK and OpenAI Responses adapters; typed transient source/route evidence and strict structured output; backend checks for stale sources, invalid hours, constraints, geographic compactness, invented IDs, dates, rest, walking time and overlapping schedules. HTTP tests cover failures, refusals, incomplete output, redirects and credential handling. The complete Python suite now passes 84 cases with Python lint/format. These modules are not wired to the public app and have made no actual provider calls.
- **Remaining:** F2 live orchestration/area checks/clustering, provider-specific display/save behavior, live endpoint and end-to-end verification; F3 richer grounded explanations; F4 scoped changes; F5 feedback dataset/evaluated training; F6 final live demonstration. None of these pending items should be marked complete from the adapter tests.
- **Next exact task:** follow [the activation checklist](live-provider-boundary.md), establish provider access/spending settings and source policy requirements, then wire bounded retrieval -> filtering -> geographic grouping -> walking checks -> structured assembly -> validated editable Plan. Keep the preview available and clearly labeled. Address generation latency separately from the short preview request timeout.
- **Open dependencies:** no OpenAI or Google Maps keys were configured when checked; no training requirement or dataset has been confirmed. The questions about those remain unanswered. Never ask for secrets in chat. Live generation and training status remain false.
- **Resume:** read this checkpoint, [the service guide](python-planning-service.md) and [the live-provider boundary](live-provider-boundary.md); inspect Git status/current commit. Continue the next step without rebuilding the form, accounts, startup or Python foundation.
- **Run:** `npm ci`, `npm run setup:ai` once per environment, then `npm run dev`. Checks: `npm run check:ai`, `npm run test:ai`, `npm run check:php`, `npm run typecheck`, `npm run format:check`, `npm test`, `npm run build`.

## UI/UX delivery - 13 December 2026

The owner resumed the saved review and authorized the usability changes. Home now serves discovery and all planning entries lead to one complete `/plan` form. Readability, destination/result hierarchy, mobile Schedule / Map & directions controls, Google Maps place/walking-route links and task-based searchable Help are implemented. Existing account, editing and private-save behavior is retained. Read [the delivery checkpoint](ui-ux-next-session.md) for the actual scope and demonstration. This supersedes the earlier embedded-Home form decision. Live-provider orchestration remains the next backend task; this UI work does not mark F2/F5 complete.


## Guided planning and edit proposals - 13 December 2026

The owner requested one question category at a time, automatic itinerary preview after building, readable schedule tables and free-chat edits. The guided questionnaire, automatic table/map preview and before/after edit conversation are implemented; see [the current delivery guide](guided-planning-and-edits.md). F4 has a working scoped foundation for shifting a day, removing a stop, renaming a day and changing a budget target, with Apply/discard/Undo and existing server validation. Guided mode is explicitly a limited parser. Optional real OpenAI intent interpretation is implemented and contract-tested but requires server credentials/explicit activation and a live smoke test. Broader replacement/optimization requests and the original live-data pipeline remain pending. No model training or provider API calls were performed for this block. Preserve the existing manual editor and account/version boundaries.

## Text-only editing and flights - 14 December 2026

The owner explicitly removed manual itinerary editing. The current [delivery guide](text-edits-and-flights.md) supersedes the old manual-editor and duplicate-overview requirements. A single schedule/map/chat workspace supports day-addressed removal, source-backed additions/replacements, reduced walking by removing a stop, timing, titles and budget-target changes. These are validated catalog edits with an optional AI intent interpreter, not connected live place retrieval or unrestricted AI optimization. F4 is still partial. Account ownership/versioning and explicit proposal/apply/undo are retained.

Flights has a functional external current-search flow plus a bounded server-only Duffel v2 live-offer adapter. Real provider access remains unconfigured and unverified; no test prices are displayed as live. Amadeus Self-Service was rejected after verifying its July 2026 closure. No booking/payment/ticket issuance is implemented. F2 live itinerary orchestration, broader F4, feedback/training F5 and final live demo F6 remain pending.

Next exact task: establish provider access and permitted spend, configure optional OpenAI and Duffel live credentials locally, perform bounded actual-provider tests, then continue the recorded live-generation pipeline. Avoid another layout rewrite or adding placeholder controls.

## Current checkpoint - written worldwide planning, 14 December 2026

Delivered the owner's free-writing change: no walking question, city dropdown, interest checklist or old manual intake; five written categories lead directly to the table/map preview. Canonical worldwide settlement resolution, source-listed nearby-place discovery, geographic clustering and global written currency validation now work through PHP/private Python. Typed destination/interests/style survive sign-in, refresh and private save/reopen. The existing text proposal/Apply/Undo and owner/version boundaries remain intact. Ordinary builds no longer use a seven-city allowlist; Rome example mode is explicit.

See [the exact data path, demo, coverage and pending work](written-world-planning.md). Final local verification passed the complete 99-case browser/model suite plus the added worldwide airport case, 164 Python cases, Python checks, PHP syntax, format, types and production build. Real public-source `Spain Granada` resolution/discovery returned HTTP 200, and browser review confirmed the written categories, automatic preview and map. GitHub CI runs the resulting 100-case browser suite together. Live LLM generation, provider hours/admission, route-before-LLM orchestration, arbitrary semantic interpretation, evaluated learning and live fare connection remain incomplete. No paid call, key configuration or model training occurred.

Next work starts from source freshness/route-before-LLM orchestration and the existing provider activation boundary. Do not rebuild this intake or reopen manual editors. Check Git/CI and this checkpoint, then preserve the same recovery/account boundaries while implementing the remaining grounded AI pipeline.

## Current checkpoint - real AI connection, 14 December 2026

Implemented explicit OpenAI-backed preference understanding, source-ID selection, geographic clustering, checked OSRM foot legs before chunked structured schedule assembly, backend validation, private asynchronous jobs, progress/cancellation, request deduplication and failure preservation. Real text changes support up to four atomic operations on a named day, fresh candidate IDs, checked affected travel and existing Apply/Undo/versioned saves. The five written categories and worldwide destination resolution remain the entry flow.

Hidden local setup (`npm run setup:openai`) keeps provider credentials out of Git/PHP/Vite. `npm run verify:openai` requires explicit confirmation for one small paid connection check. Neither key/credits nor permitted live test spending are configured yet, so actual activation and real-account smoke tests remain pending. No paid request, fabricated live response or model training was performed. Read [the connection guide](real-ai-connection.md) for exact instructions, coverage, jobs and usage boundaries.

Next exact step: owner supplies the key privately through the setup command and verifies API credits, then performs the explicitly confirmed connection check. After that, verify a short actual AI build and natural-language edit with agreed spend and save/reopen. Full opening-hour/admission/cafe coverage, richer F3 evaluation and F5 training remain incomplete. Local verification: 185 Python tests and three private-configuration tests passed; all 100 existing browser/model cases passed in the integrated regression run, and the five new AI browser cases passed after correcting a test readiness race. The new AI checks include mobile overflow/accessibility, completed-result PHP ownership/validation and checked-route Undo. TypeScript, PHP syntax, Ruff, Prettier and production build pass. One actual public Granada foot-route batch returned a matched walking leg; no paid AI call was made. GitHub CI passed the complete 105-case browser suite, 185 Python cases and the production build. The Windows hidden-input setup was verified separately in an isolated terminal with a fake key.

## Current checkpoint - free Gemini provider, 14 December 2026

The owner rejected paid keys. Official provider research selected Gemini Free with stable `gemini-3.1-flash-lite` as the default and the currently free `gemini-3-flash-preview` as an explicit alternative. Native Gemini JSON output now serves the existing grounded build/atomic edit pipeline. Free-model checks, free-project confirmation, quota/error handling, cancellation-aware request pacing, input identifier guards and free-data notices are implemented. The launcher forces free-only mode, removes OpenAI credentials and protects the confirmed local free profile from unrelated global provider settings. No automatic paid/provider/model fallback or Google billing/tool activation exists.

Use [the free AI guide](free-ai-options.md). The owner needs a private key from a Free-tier AI Studio project with billing disabled, then `npm run setup:gemini` and `npm run verify:gemini`. Do not ask for secrets in chat or ask the owner to purchase credits. Account/project verification may be required; use Google's free verification rather than billing. The app cannot infer billing status from a key, so the Free-tier/billing-disabled condition must be checked in the owner's account. Gemini's unpaid data terms are explained; use non-sensitive example trips.

Local verification passed 216 Python cases, five configuration cases and twelve focused browser cases, including mobile accessibility, quota recovery, private saves and the original planning flow. Hidden-key setup was terminal-tested using a fake key in an isolated directory. No real Gemini key was saved and no real model call was made. Full CI and production checks follow at delivery. Live opening-hour/admission/food coverage, richer explanations/evaluation and model training remain pending.

## Current checkpoint - redesign and trip tools, 16 December 2026

- **Design:** the eight overlapping stylesheets were replaced by one design system, `frontend/src/app.css` (system font, one green accent, 16px minimum body text, print styles). Home, planner, itinerary, costs, flights, My trips, sign-in and Help were rewritten for shorter copy and clearer hierarchy. No product behavior or claim boundary changed: text-only edits, free writing, the Gemini free-tier notice and the identifier guard are all preserved.
- **New trip tools** (`planner/TripTools.tsx`): Add to calendar (`.ics` in the destination time zone, RFC 5545 byte-safe line folding in `planner/calendar.ts`), Print or PDF (`planner/PrintItinerary.tsx` prints every day as a table), Share (native share on touch devices, otherwise copy to clipboard) and Download (.txt).
- **Writing help:** `components/IdeaChips.tsx` adds optional "+ idea" phrases to the written interests and day-style answers. They only append text and disappear once a phrase is present; this is not a fixed selector, and the answer stays free text. The change chat offers three example requests that match the supported text operations.
- **My trips:** photo cards with a countdown ("In N days", "Happening now", "Past trip") or Draft. Search, sort and filters appear only when there are two or more trips.
- **Destination lookup fixes** (`ai_service/geography.py`): withdrawn ISO codes (FX, UK, SU, YU and others) no longer replace current ones, so "Paris, France", "London, United Kingdom", "Moscow, Russia" and similar resolve. When one major city clearly dominates same-name villages in the named country (at least 100,000 people and ten times larger than the others), it is chosen; for example, "Berlin, Germany" resolves to the capital. Similar-sized matches still ask for the region.
- **Verification:** 219 Python tests, lint and format, typecheck, Prettier, PHP syntax and production build passed. The browser suite (111 cases, including the new `trip-tools.spec.ts`) passes in full. One timing race in `written-world.spec.ts`, where the test typed before the step change finished, was fixed in the test, and repeated runs passed 60/60. The running local planning service must be restarted to pick up the lookup fix.
- **Next:** a real Gemini Free smoke test with the owner's own key is still pending (see docs/free-ai-options.md). Candidate features: hotel area suggestions, a packing or notes list per trip, and drag-free reordering through text edits.

## Current checkpoint - any-place destinations, 16 December 2026

- **Done:** travellers can type any city or town, with or without the region or country. `resolve_city` (`ai_service/geography.py`) automatically picks a clearly dominant city ("Paris" means Paris, France; "Berlin" means the capital). When a name is truly shared (Granada, Springfield), it returns up to five choices through `AmbiguousPlace`. PHP (`planning.php`) validates them and passes them as `error.fields.choice_N`, and the planner shows "Which one do you mean?" buttons that look the choice up again. A country alone gets the answer "Which city in Italy?". The Granada example placeholder and help text were removed. Python tests: 223. The browser test is `written-world.spec.ts` › "a name that matches several places offers them as choices". All five live choices tried resolve back to the same place.
- **Home:** the destination grid was replaced by a "More than a list of places" section showing map, text changes, calendar/print/share and saved trips.

## Owner's roadmap - 16 December 2026 (not implemented)

The owner wants the product to feel AI-first and complete, using free models only. Suggested order, one finished block per session:

1. **Starting point:** done; see the checkpoint below.
2. **Official sign-in:** Continue with Google is done (see docs/google-sign-in.md; the owner must add a client ID). Still to do: add "Continue with Google" (OAuth through Google Identity Services) alongside email and password, plus email verification and password reset by email. This needs the owner to create a Google OAuth client ID and a mail sender; never commit secrets.
3. **AI everywhere, free only:** Gemini Free stays the default (Flash and Flash-Lite are free in AI Studio; the data terms require non-sensitive inputs). Groq's free tier (about 30 requests/min and 1,000/day on gpt-oss-120b, per late-2026 roundups) is a good free fallback for edits and suggestions. OpenRouter `:free` models allow only 50 requests a day without credits, so they're unsuitable as the primary provider. Use AI for: destination interpretation of free text when the geocoder fails, trip titles and day summaries, "why this stop" notes, and edit requests. Keep source-backed places and server validation in charge.
4. **Tickets and flights:** Amadeus Self-Service closed on 17 July 2026, so there's no free self-serve flight search from it. Keep the current search/compare boundary (Duffel test mode is already wired). Never fabricate fares or issue tickets. Attraction tickets could link out to official venue pages first.
5. **More:** a packing list or notes per trip, weather for the trip dates (Open-Meteo is free), opening-hours warnings when sources provide them, and sharing a read-only trip link.


## Current checkpoint - place to stay, 16 December 2026

- **Planning service:** `Preferences.stay` holds `{label, latitude, longitude, source_url}`. `geography.resolve_stay` uses OpenStreetMap Nominatim, bounded to about 30 km around the destination and to its country, rate-limited to 1 request/second, with the project User-Agent. It merges duplicate venues within 500 m and returns `AmbiguousPlace` choices for distinct matches. `planner.destination_center` falls back to the centroid of curated places for catalog cities without coordinates. The `PlanningRequest` validator rejects a stay more than 40 km from the destination. The catalog/discovery preview walks each day's chain from the end nearest the stay. The first stop's `travel_minutes_before` is the estimated walk from the stay, and the start time is rounded up to 5 minutes. The AI path (`generation.to_plan`) applies the same estimated first leg; route checking with OSRM from the stay is still pending. New endpoint: `/v1/stays/resolve`.
- **PHP:** `/api/stays/resolve` (`destinations.php` `resolve_stay_place`) loads destination coordinates server-side, so the browser never sends coordinates. `valid_stay` checks the label, coordinates and OpenStreetMap source URL in lookups and in saved trips (`plans.php` keeps `stay` in `planning.preferences`).
- **Website:** an optional "Where are you staying?" question on step 3 with "Which one do you mean?" choices, and a "Staying at" review row. Changing the city clears the stay. The itinerary shows "N min walk from <hotel> · estimate" on the first stop and "N min walk back to <hotel>" at the end of the day. The map adds a house pin and the line runs from the stay and back. Google Maps walking routes start and end at the stay.
- **Also fixed:** chips had no base style anywhere (they rendered as grey buttons); `.chip` is now a shared pill style.
- **Tests:** `ai_service/tests/test_stay.py` (9 tests), `tests/frontend/stay.spec.ts` (2 end-to-end tests through PHP and Python, including saving and server refusals). Live checks: Hotel Artemide and Via Nazionale 22 in Rome resolve; Termini and Park Hyatt Tokyo resolve or offer choices; Eiffel Tower is refused for Rome.
- **Next:** check the walk from the stay with OSRM in the AI path; let the chat change the stay ("I moved to a hotel near Termini"); then Google sign-in.


## Current checkpoint - Continue with Google, 16 December 2026

Implemented `/api/auth/google`, which verifies ID tokens locally against Google's keys, then links or creates the account (`users.google_sub`, with a migration). The sign-in and registration pages show the button when `GOOGLE_CLIENT_ID` is set. Four end-to-end tests use a key generated at run time. The owner must create a client ID (see docs/google-sign-in.md) before a real sign-in can be tried. Next: email verification and password reset, which need an email sender; changing the stay by chat; checking the walk from the stay on real streets in the AI path.

## Current checkpoint - trip weather, 16 December 2026

Each itinerary day shows its weather from Open-Meteo (free, no key), with the source linked.
- **Trips that start within 15 days:** the daily forecast (condition, high/low, chance of rain).
- **Later trips:** what was recorded on the same calendar dates in the most recent year already in the archive, labelled "On this date in <year>". It is never presented as a forecast. 29 February uses 28 February.
- **Code:**
  - `ai_service/weather.py` (`/v1/weather`): drops missing or impossible values instead of guessing them.
  - PHP `GET /api/weather?destination_id&start_date&end_date` (`destinations.php` `trip_weather`): validates dates (up to 30 days), loads coordinates server-side, and allow-lists the returned fields.
  - Frontend: `planner/weather.ts`, which shows nothing when weather is unavailable.
- **Tests:** browser tests stub `/api/weather` by default (`fixtures.ts`). Coverage is `ai_service/tests/test_weather.py` (6 tests) and two browser tests in `trip-tools.spec.ts` (display and server validation).

## Current checkpoint - read-only share links, 16 December 2026

- **Owner side:** owners of a saved trip get a "Copy share link" tool. It calls `POST /api/trips/share`, which stores the SHA-256 of a random 256-bit token in `trips.share_token_hash` (added by migration) and returns `/shared/<token>`. Sharing again replaces the old link, and "Turn off link" (`/api/trips/unshare`) removes it.
- **Visitor side:** `GET /api/shared?token=` is public and rate-limited. It returns the itinerary without the owner's written notes, exclusions or place to stay, and without the version or save time.
- **Shared page:** `/shared/:token` (`pages/SharedTrip.tsx`) shows the trip read-only with calendar, print, share and download, and no chat or editing. Revoked or invalid links show a clear "This trip isn’t available" page.
- **Tests:** `tests/frontend/sharing.spec.ts` (owner flow with a signed-out visitor, privacy of the response, revocation, link rotation, token format, strangers refused).

## Current checkpoint - useful Home, questions, flight comparison, 16 December 2026

- **Home is now a starting point.**
  - A "Where are you going?" box and idea chips open `/plan?place=…`. The planner fills the destination, clears any old stay and focuses the start date.
  - Signed-in travellers see the trip that is open and their next saved trip with a countdown.
  - The features cover the map, chat edits, weather and share links.
- **Help page removed.** Its useful answers are a Questions section on Home (`/#questions`), and `/help` redirects there.
- **Planner:** step 1 no longer has the stray "Back to destinations" link.
- **Flights compare current prices on real sites.**
  - "Flying from" accepts a city or a code, and Google Flights always works.
  - With both airport codes, prefilled Kayak and Skyscanner links appear too (`compareLinks` in `pages/Flights.tsx`), carrying dates, travellers and the nonstop choice.
  - The live in-app fare search (Duffel) still appears only when configured.
  - No fares are invented.
- **Next for flights:**
  - Look up airports from a city name. This needs an airport dataset, for example the `airportsdata` package; installing it was not approved this session.
  - Show real in-app fares once a free or owner-approved fare provider is chosen.

## Current checkpoint - hotels and the trip checklist, 16 December 2026

- **Before you go checklist:** every itinerary shows Flights and Place to stay (`planner/TripChecklist.tsx`). The stay item shows the chosen hotel when one is set.
- **Hotels tab (`/hotels`, `pages/Hotels.tsx`, `planner/hotels.ts`):**
  - the chosen stay, with the estimated average walk to the trip's stops;
  - the best area: the centre of the mapped stops and the stop nearest it, with a Google Maps "hotels near" link;
  - Booking.com, Google Hotels and Airbnb searches prefilled with the city, dates and guests;
  - same-day trips say there is no night to book.
- No prices are invented. Booking happens on the chosen site.
- **Next:** change the stay by chat, and show live hotel prices in-app once a free provider is chosen.

## Current checkpoint - airport lookup, 16 December 2026

- **Data:** `ai_service/data/airports.json` holds 4,009 airports with scheduled service and IATA codes, built from OurAirports (public domain) and about 290 KB.
- **Lookup (`ai_service/airports.py`):**
  - `search_airports` matches a code, a city, or a whole word of the airport name, accent-insensitive.
  - `airports_near` returns airports within 150 km, preferring main airports under 60 km.
  - Service endpoints: `/v1/airports/search` and `/v1/airports/near`.
- **PHP:** `GET /api/airports?q=` and `GET /api/airports/near?destination_id=` are rate-limited and allow-list the returned fields.
- **Flights page:** the nearest main airport is preselected and the alternatives shown with their distance. A typed city suggests its airports, so Kayak and Skyscanner links work without knowing codes.
- **To refresh the data:** download https://davidmegginson.github.io/ourairports-data/airports.csv and keep rows with `scheduled_service=yes` and a 3-letter `iata_code`.

## Current checkpoint - change the hotel by chat, 16 December 2026

- **Supported messages:** "I'm staying at …", "my hotel is …", "change my hotel to …", "we moved to …" and "hotel: …". Either apostrophe works.
- **Routing:** `stay_request()` in `planning.php` recognises these messages, and the frontend sends them through the checked synchronous path even in AI mode.
- **Service (`ai_service/stay_edit.py`, `/v1/stay/change`):**
  - resolves the place near the destination (Nominatim) and re-estimates each day's first walk;
  - a first hotel keeps the stop times and says when to leave;
  - switching hotels keeps the departure and moves the stops by the walk difference;
  - a day that would end after 18:30 is refused;
  - several matches become a question.
- **PHP check (`propose_stay_change`):** only the stay, a uniform time shift per day and the first walk may change. Everything else is refused.
- **Tests:** the test server answers address lookups from `tests/frontend/data/nominatim.json` (env `STAY_SEARCH_FIXTURES`). Coverage is `ai_service/tests/test_stay_edit.py` and the chat test in `tests/frontend/stay.spec.ts`.

## Current checkpoint - password reset, 16 December 2026

- **Flow:** "Forgot password?" on sign-in leads to `/forgot-password`, then an emailed one-time 30-minute link to `/reset-password#token=`. See `docs/email-and-password-reset.md`.
- **Code:**
  - `backend/src/password_reset.php`;
  - `backend/src/mail.php` (`log` or free Resend sender);
  - `users.reset_token_hash` and `reset_expires_at`, added by migration;
  - `frontend/src/pages/PasswordReset.tsx`.
- **Tests:** `tests/frontend/password-reset.spec.ts` reads the test server's outbox.
- **Owner step:** to send real email, set `MAIL_TRANSPORT=resend`, `RESEND_API_KEY` and `MAIL_FROM` privately.

## Current checkpoint - packing list, 16 December 2026

- **Packing tab** (`/packing`, `pages/Packing.tsx`): ticks are kept per trip in the browser.
- **Rules list, always available (`ai_service/packing.py`, `/v1/packing`):**
  - essentials and clothes for the number of days;
  - weather items from the forecast or a labelled past year;
  - items for the plans: walking shoes, covered shoulders for religious sites, swimwear, a daypack for hikes, a smarter outfit for evenings.
- **AI tips:** when free Gemini is configured (`AI_GENERATION_ENABLED`), up to six tips are added. Only the city, country, dates, stop titles and weather are sent, never personal notes. Duplicates are dropped, and any AI failure falls back to the rules list.
- **PHP:** `POST /api/packing` validates the plan and allow-lists groups and short text.

## Current checkpoint - well-known places and budget hotel picks, 16 December 2026

- An end-to-end Lisbon test exposed weak discovery: Wikipedia geosearch returned whatever pages sat nearest the centre (two plain squares, a jazz club). Discovery now asks Wikidata first (`wikidata_places` in `ai_service/discovery.py`): visitable types (castles, palaces, museums, temples, shrines, parks, markets, viewpoints) within 7 km with at least 10 language sitelinks, most-documented first, cached per city. Interest matches lead; plain squares and sports/shopping venues only appear when asked for; days lead with their best-known sight (`geographic_groups(..., by_rank=True)`). Fewer than six results or a slow/unavailable Wikidata falls back to the Wikipedia path unchanged. Lisbon, Kyoto and Marrakech now produce their headline sights; Istanbul's query can exceed the 20 s limit and falls back.
- The local site check accepts both `localhost` and `127.0.0.1` for the configured loopback origin (`allowed_origins` in `backend/src/http.php`); real domains remain exact.
- Hotels tab: "Picked for your budget" (`POST /api/hotels/pick` -> `/v1/hotels/pick`, `ai_service/hotels.py`). The trip budget per day (rough euro conversion, used only to choose a class) selects budget / mid-range / comfort; real OpenStreetMap hotels with star ratings near the median of the plan's stops are ranked by class fit and distance. No prices are shown or invented: each pick links to a Booking.com search for that hotel and dates, its own website when listed, and "Start my days here", which opens the itinerary chat with "I'm staying at ..." drafted for the existing stay-change flow.
- Tests: `test_wikidata.py`, `test_hotels.py`, two browser tests in `trip-tools.spec.ts`; the browser fixture stubs `/api/hotels/pick` with a 503 by default.
- Next: send the stay pick through the AI build when Gemini is configured; live in-app hotel prices still need a provider.

## Current checkpoint - realistic days and hotel legs, 16 December 2026

- Lunch is no longer scheduled mid-morning: when the first stop ends early, the "Lunch, coffee & free time" break runs until at least 13:00 (planner.py and the browser copy in curated.ts). Main stops stay at two or three per day as the requirements set.
- A hotel leg longer than a 35-minute walk is planned as bus, train or taxi (`stay_leg` in planner.py, `stayLeg` in stay.ts): roughly 12 minutes of walking and waiting plus 18 km/h door to door, rounded to 5 minutes and labelled as an estimate, not a timetable. The build, the AI path, the stay change by chat and the itinerary labels all use it.
- Hotel picks prefer the English OpenStreetMap name (`name:en`) when one exists.

## Current checkpoint - stop ratings for F5, 16 December 2026

- Explicit feedback capture is implemented: "Good fit" / "Not for me" on each place of a saved trip, stored per account in `stop_ratings` with a server-side snapshot of the stop, plus a pseudonymised CSV export (`npm run export:ratings`). See docs/stop-ratings.md. Tests: `tests/frontend/ratings.spec.ts` (ownership, validation, persistence, clearing, guests).
- F5 remains partial: no baseline, held-out evaluation or trained model yet, and the app makes no learning claim. The next step is to collect ratings, define the baseline and evaluation, then train only when the data supports it.

## Current checkpoint - built-in city list, hotel street checks, docs, 16 December 2026

- `ai_service/data/places-seed.json`: well-known places for about 30 popular cities, built from Wikidata with the app's own parser (the build script ran with a 90 s limit per city; Istanbul's live query exceeds the app's limits). Lookup order: memory -> 30-day disk cache -> built-in list (matched within 0.01°) -> live Wikidata -> Wikipedia. Python tests disable the list through `conftest.py`.
- The removed-place filter now drops only descriptions that start with "former"/"destroyed" or say demolished/defunct, so "mosque and former church" (Hagia Sophia) is kept.
- AI path: `stay_walks` checks each day's first walk from the hotel with one OSRM foot table request; a checked walk replaces the estimate, a long way keeps the transit estimate, and any routing problem falls back to the estimate without stopping the build.
- The itinerary's "Place to stay" card names the top budget pick ("Mid-range pick: ..."); picks are fetched once per trip shape (`planner/hotel-picks.ts`) and shared with the Hotels tab. The Hotels tab's average time from the hotel uses walk-or-transit.
- README user flow rewritten to match the product; `docs/demo-guide.md` is a ten-minute walkthrough with the honest limits.
- Follow-up: built-in cities match the nearest entry within 8 km (geocoders put Istanbul, Tokyo and Kyoto 1.5-2.5 km from the list's centres). When no hotel of the budget's class is within about 1.3 km, a second search covers about 3 km; the itinerary card says "Suggested" instead of the class when the top pick still does not match. Hotel names drop a trailing note in another script ("Seven Hills Hotel вид с крыши" -> "Seven Hills Hotel").
- Follow-up: statues and sculptures inside or within 300 m of a listed museum are not separate stops unless sculpture is asked for (Venus de Milo, David); landmark statues stay (Christ the Redeemer, Statue of Liberty). Places described as no longer there ("which stood", "destroyed in" without "rebuilt") are skipped, and sports clubs and nightclubs join stadiums and malls as only-when-asked.

## Checkpoint, 16 December: first live free-Gemini build and edit

The owner set up and verified the free Gemini key. A real Rome build (3 days, EUR 400, "ancient Rome, Baroque churches and good views", "no shopping malls") and a real chat edit ("swap the Roman Forum for a viewpoint ... start that day at 10:00" -> Palatine Hill, 10:00, walk checked, Apply/Undo) both worked in the app. Fixes the live run needed:
- The model added access/crowd categories nobody wrote ("no shopping malls" -> "Busy landmarks"), which stopped the build. Those two categories now count only when the traveller's own words mention stairs/steps/access or crowds/queues.
- The model's clock times left less than the checked walk between stops. The server now sets times (`fit_times`): it keeps the model's stops, order and wording, keeps a model time when it leaves room, and the result still goes through `validate_schedule`. Invented IDs are passed through untouched so validation rejects them.
- Lunch sits between the morning and afternoon visits, not before 11:30; a short first visit starts later instead of leaving a gap before lunch.
- Visit lengths are estimates by kind and fame (`visit_minutes`): big famous sites 2 h, other museums/palaces 1.5 h, churches 45-60 min, statues/arches/squares 30 min.
- The AI build passes the traveller's interests and exclusions to place discovery.
Gemini free-tier terms still apply: example trips only. The build took about 40 s with the spaced free-quota calls.

## Checkpoint, 16 December (evening): owner's "AI searches everything" redesign

Owner direction (16 Dec): real named places for every interest, flights/hotel as part of the trip, no stay question, a required starting city with transport and prices, more varied plans. Delivered and verified (292 Python, 133 browser tests; live Gemini build of Dekwaneh from Tripoli):
- `ai_service/local_places.py`: interest words map to OpenStreetMap categories (restaurants, cafés, golf, beaches, spas, gyms, parks, hiking, viewpoints, theatres, zoos, theme parks, diving, ski...), and other written interests ("paintball") are searched as written, through Nominatim (free, 1 request/s, shared lock). Ranked by documentation (Wikidata/website/hours/cuisine) and distance with a little randomness; never called ratings. Places in a suburb with no famous sights now come from the map instead of an error. Each lunch break becomes "Lunch at <named restaurant within ~10 min>" with alternatives and the OSM link (still place=None, nothing booked).
- The AI selection prompt no longer asks for clarification when a category looks scarce, and asks for a varied mix. Landmark order is gently shuffled per build.
- `hotels.add_hotel`: every build (AI, discovery, example) sets the top budget hotel as the stay; first legs are estimated from it. The planner's "Where are you staying?" question is removed; the Hotels tab marks "Your hotel" and offers "Switch to this hotel" (chat edit). Browser test servers set HOTEL_AUTO_PICK=0.
- `ai_service/getting_there.py` + `POST /api/getting-there`: from the required "Travelling from" answer (Home "From" box or planner step 1; the Rome example is exempt), taxi with an estimated price range in the trip currency (country rate tiers, road distance), bus/train via Rome2Rio search, flights via Google Flights/Skyscanner with same-country airports. No fares are invented. Origin is stored privately in planning.preferences and hidden on shared links.
Still pending: real ratings (Google Places is paid; Gemini free-tier Google Search/Maps grounding not yet checked), live flight/hotel prices (needs a provider account).

## Checkpoint, 17 December: full days, booked journeys and the owner's travel-agent brief

The owner shared a long "intelligent travel planning platform" brief. Delivered in this block (free sources only, nothing invented):

- **Full days** (`ai_service/day_frame.py`). After the sightseeing core is built and validated, each day gets breakfast at a café near the hotel, a named dinner near where the afternoon ends (never the lunch place), visible free time for long gaps, and the way back to the hotel. These entries use `frame-` ids. Edits strip and rebuild them (`around_edit`), so the existing edit rules and the 18:30 sightseeing limit are unchanged. Other days are copied back byte-for-byte, so the PHP "only this day changed" checks still pass. `DAY_FRAME=0` turns this off in browser tests.
- **Booked times.** In "Getting there" → "Already booked?", the traveller chooses flight or ground, the landing airport, the day 1 arrival time and the last-day departure time. `POST /api/journey` → `/v1/journey` previews what no longer fits before Apply.
  - Day 1: landing, about 45 min for passport and bags, an airport taxi with an estimated fare range, then check-in. The day's visits move to after check-in.
  - Last day: bags collected, a taxi to the airport, and arrival 2 h 30 min (abroad) or 1 h 30 min (domestic) before the flight.
  - Stored in `preferences.journey`, which is hidden from shared viewers.
- **Connectors** show the distance (straight line × 1.3) and a Google Maps directions link. Meal entries show their own Maps and OpenStreetMap links.
- **Quick requests** in the change chat: "I'm tired" (handled like less walking), "It's raining" and "Make it cheaper" (the AI editor).
- **Build progress** lists the server's real finished steps (`stages` on the job). No timers.
- **AI place selection** is now repaired, not rejected: invented IDs are dropped, repeats merged, excluded places removed and known must-sees kept.

Still not done from the brief: live flight/hotel prices and ratings (they need paid or keyed providers), live trip mode, What's near me, Leave now, multi-city trips, and true streaming instead of polling.

## Checkpoint, 17 December: locked activities

- Each stop, lunch, breakfast and dinner has Lock, then "Keep the time too", then Unlock. Locks are stored in `preferences.locks` as `{activity_id: "place" | "time"}`, saved with the trip and hidden from shared viewers. An empty map is left out, because PHP writes it as `[]`.
- `ai_service/locks.py` checks every chat edit, AI edit job, hotel change and booked-times change against the plan before it. Removing, replacing or moving a locked item to another day, or changing the time of a "time" lock, is refused with the reason.
- "I'm tired" never picks a locked stop. The AI editor is told the locked IDs. A locked breakfast or dinner is kept when meals are rebuilt.

## Done (owner, 17 December, later message): Home as a simple start page

- The owner says the budget guide is inaccurate: remove it. Home was also too close to Plan a trip, because it had a second copy of the trip form.
- Make Home like the well-known itinerary apps (the owner named Wanderlog as the reference for the kind of page, not to copy): a centered headline and short line, and one "Start planning" button that opens /plan, where every plan starts. No trip form on Home.
- Below that, explain what the planner does (the real features, honestly worded), then the trips and questions that are already there.

## Checkpoint, 17 December: Home as a simple start page (done)

- Home is now:
  - a centered headline and short line, one "Start planning" button to /plan, and a real screenshot of a planned Rome day with its map (`public/images/home/itinerary-preview.jpg`, OpenStreetMap credit visible in the image);
  - a Today card and Your trips, only when the traveller has trips;
  - "Everything your trip needs" (six real features), "How it works" (three steps), Questions (still the target of /help), and a closing "Start planning".
- The owner rejected all of these on 17 December: a trip form on Home, Explore/destination suggestions, saved destinations and the budget guide ("not accurate"). Do not bring them back.

## Superseded (owner, 17 December): first Home redesign brief. Only the Today card and Your trips were kept; Live Trip Mode is still to do

Pending, not started. Keep the exact colour palette (forest green, white), typography, logo and brand. It should feel like Airbnb, Google Travel or Booking.com as a returning user: functional, not marketing.

- **Remove:** "Try Lisbon/Kyoto…" ideas, prompt chips, slogans, feature showcases, "how it works" and "why us" sections, invented statistics, reviews and testimonials, sparkles, glow, gradients, heavy glass or rounded cards, an oversized hero.
- **Sections:**
  1. **Plan a trip:** a compact photo header with from, to, date range, travellers, budget and a Plan button. Add location autocomplete and an expandable "more preferences". Connect it to the existing planner and keep the answers.
  2. **Your trips:** ongoing, upcoming and unfinished trips with photo, dates, countdown, status, Continue and View. Hidden when there are none.
  3. **Explore destinations:** editorial photo grid with filters (recommended, beaches, cities, nature, adventure, culture, romantic, budget-friendly). Show name, country, suggested length, Save and Plan. Real information only, no invented prices.
  4. **Explore by budget:** from city, budget, month, length and travellers give suitable destinations, with honestly labelled cost estimates and a Plan button.
  5. **Saved places and Recently viewed:** shown only when there is real data.
- **Adapts to the visitor:**
  - new visitor: plan and discover;
  - returning: trips, saved places, recommendations;
  - currently travelling: Live Trip Mode (today, next activity, leave-by time, directions, weather).
- **Smart features in context, not promoted:** replan, I'm tired, rain, lock, cheaper, near me, leave now, packing.
- **Quality:** no dead buttons and no mock data; loading, empty and error states; optimised images; responsive. Visually checked, and builds and tests pass.

## Next session: where to resume (17 December, late)

Pushed today: locks (af3f6d6), the simple Home (b429d85), chat place search (a98dc6d). Owner's queue, in order:
1. ~~Prices on every activity~~ — done 17 December (see the checkpoint below). Cheaper option done ("make day N cheaper" swaps paid sights for free places). Still open: **AI web search for prices and hours** (see the to-do below; it replaces the earlier Wikidata idea).
2. ~~A proper sign-in and create-account page~~ — done 17 December.
3. Chosen flights and hotels (the owner's brief; needs keyed providers, free tiers only).
4. Ready-made guides (our own, not copied from Wanderlog; ask for the departure city first).
5. ~~Scrolling to the top when switching pages and tabs~~ — done 17 December.

**Start the next session with 3 or 4.** Both are multi-hour. Flights and hotels need the owner's free-tier provider keys, so list the exact keys first.

## Checkpoint, 17 December: chat changes search for real places

- `ai_service/edit_search.py`: when a chat request names a cuisine or a kind of place (pizza, sushi, café, bar, museum and the other `local_places` categories), it searches OpenStreetMap near that day's stops before the editor decides. Matches within 1.5 km, minus exclusions and places already in the trip, are added to the candidates and marked `searched`. The AI is told to use them, to choose the stop itself when the request says "any", and never to ask the traveller to name a venue.
- Food requests that name no particular stop ("replace any activity by eating pizza") move that day's lunch to the nearest matching restaurant at the same time, and every sight stays. This works without the AI as well.
- Found places show their kind and cuisine, a Google Maps link and the OpenStreetMap listing; food costs say "price to confirm".
- Checked live with free Gemini (Rome): lunch moved to Pizzeria Bisteccheria, about 4 min from the Colosseum. Python tests cover the search, the candidates sent to the AI, the replacement and the lunch swap.
- Still to do from this item: prices on every activity, and going over budget with a clear notice. Breakfast sometimes picks a pizzeria tagged as a café; consider preferring cafés and bakeries.

## To do (owner, 17 December): chat edits that search, and prices on every activity (search part done above)

- **Problem seen live:** the owner asked "replace any activity by eating pizza in a restaurant". The planner answered that it had no restaurant candidates and asked for a name. That is a failure.
- **Search inside chat edits:** when a request names food or a kind of place that is not in the plan's candidates (pizza, sushi, a rooftop bar, a beach), search for real places first. Use the same OpenStreetMap search as discovery and lunches, near that day's stops. Then propose the replacement: choose the stop that is easiest to swap if the owner says "any", re-time the day, and check walking legs. Never ask the traveller to name a place we can search ourselves. Ask only if the search finds nothing, and then say what was searched.
- **A price next to every activity:** show an estimated cost on each stop, meal and transfer. Use free sources: a published entry fee from the source, the venue's price level, or the country price level from the taxi table. When we have nothing better, use an AI estimate. Always mark it as an estimate with where it came from; never show a made-up exact price as fact. Day totals and the trip total add these up.
- **Going over budget:** if a request (or the interests) needs more money than the budget, the planner may go above it. It must say so clearly ("about EUR x over your budget") and offer a cheaper alternative.

## To do (owner, 17 December): flights and hotels chosen for the trip

- Departure location defaults to Beirut, Lebanon (BEY). The traveller can change it by hand or use their current location.
- The itinerary stays built mainly around interests, preferences, travel style, length and budget.
- Split the total budget sensibly across flights, accommodation, food, local transport and activities.
- Search real flight and hotel APIs and pick the options that fit the estimated budget:
  - flights out and back: airline, flight number, departure and arrival times, duration, stops, total price, booking link;
  - hotel: name, photos, rating, location, amenities, nightly price, total for the stay, booking link. It should be near the planned activities.
- Fit the arrival and departure days to the flight times without dropping the traveller's main interests. (Booked times already work by hand; this would do it automatically.)
- Include the chosen flights and hotel in the trip's estimated total.
- Let the traveller change flights and hotels afterwards, by picking one or by writing a request. Then update the affected times, transfers and costs and keep the rest of the plan.
- These are recommendations, never bookings. Show the real research progress while building.
- **Never fabricate prices, availability or flight details.** Real fares and hotel prices need keyed providers (for example Amadeus Self-Service, Duffel, or Booking/Expedia affiliate APIs). Build the integrations behind private configuration and list exactly which keys the owner needs. Free tiers only, in line with the free-AI rule, and no paid sign-ups made for the owner.

## To do (owner, 17 December): a proper sign-in and sign-up page

- The owner dislikes the current sign-in page: a "Welcome back" heading and an unrelated Paris photo beside the form.
- Design one clean account page for sign-in and create-account, in the style of well-known travel apps: centered and focused, clear switching between "Sign in" and "Create account", and a short line on what an account gives (saved trips, share links, other devices). No decorative random photo. Keep the existing working behaviour: CSRF, rate limits, show-password, forgot password, the unsaved-trip handover and Google sign-in if configured. Check it on desktop and mobile, and keep the tests passing.

## To do soon (owner, 17 December): ready-made trip guides, like Wanderlog's Guides

- The owner wants a "Guides" section: browse ready-made itineraries by destination (for example "3 days in Rome"), open one, and use it as a starting point.
- The owner suggested taking Wanderlog's guides directly. **Do not copy them.** That content belongs to Wanderlog and its users. Build our own guides instead: generate them with our own pipeline (real places from OpenStreetMap and Wikipedia, grouped days, checked walks), review them, and store them as published guides. Wanderlog is a reference for the idea and layout only.
- Requirement: before showing price estimates, ask for the departure location, so flight cost can be estimated (as a search/compare range, never an invented fare; see the flights and hotels to-do). Opening a guide copies it into the traveller's own trip, where every edit, lock and chat change already works.
- Needs: a guides list page (filter by city and length), a guide page (days, map, estimated costs), "Use this trip" (asks departure city and dates), and a small admin or script to generate and publish guides.

## To do later (owner, 17 December): scrolling when switching pages and tabs

- Moving between pages and between the top tabs (Itinerary, Costs, Flights, Hotels, Packing, and the nav links) does not always land at the top of the page. Fix every such case so each switch opens at the very top, unless a link targets a section on purpose (such as /#questions or "Ask for a change"). Check desktop and mobile, and add a browser test.

## Checkpoint: estimated prices on every stop (17 December)

- `ai_service/pricing.py` fills each missing amount with a labelled estimate. It runs at the end of `frame_days`, so new plans and every change get one.
  - The estimate uses the country price level (the taxi table) and the kind of place: a museum or paid site, breakfast, lunch, dinner, a café or a snack. It is converted to the trip currency.
  - Churches, squares, parks, viewpoints and streets show 0.00, with a note that tours and extras cost more.
  - Taxis show the middle of their range.
  - A real price is never replaced. Kinds it cannot judge, and currencies it cannot convert, stay "To confirm".
  - Every estimate starts with "Estimate:" and says "not a quote". The text is at most 100 characters, the database limit: longer text was rejected with "Some trip details are invalid".
- The day schedule shows "estimate" under each estimated price, with the basis on hover.
- The trip header shows "About EUR x over your EUR y budget" when the estimated sights, meals and local travel cost more than the budget, and suggests a change such as "Make day 1 cheaper with free places". This notice has not been seen live yet: the test trip came in under budget.
- `PRICE_ESTIMATES=0` turns estimates off. Python tests and the browser-test servers use it; `tests/test_pricing.py` covers the estimates.
- Also fixed: when choosing places, the AI read each place's category tags ("avoidTags": Museums) as the traveller's exclusions. It then refused "ancient history and museums" as a contradiction. The tags are now sent as `kind_tags`, with an instruction that they describe the place only.
- Rome check (EUR 150 budget): breakfast EUR 10, Roman Forum EUR 16, lunch EUR 20, Trajan's Forum EUR 16, dinner EUR 32; EUR 94 for the day.

## Checkpoint: the Rome example needs a departure city (17 December)

- `GuidedPlanner.tsx`: "Use the Rome example" keeps the traveller's "Travelling from" answer. When it is empty, the planner goes back to step 1 with the error and the field focused. The `example_mode` exemption is gone from the Next and Build checks.
- Tests now fill "Travelling from" before clicking the example. A new test in unified-planning covers the error.
- The browser tests pass: 59 in the six suites that use the example. The chat-edit tests in text-edits-flights answer `/api/getting-there` with a quick 503. In the offline test setup that lookup kept the AI service busy, so chat proposals and saves ran late.

## Checkpoint: a cleaner sign-in and create-account page (17 December)

- `AuthPage.tsx` is now one centered card, with no photo.
  - A "Sign in | Create account" switch sits on top.
  - The heading (h1 "Sign in" / "Create an account") has one line under it.
  - When a trip is open and not saved, a note says the trip stays open and is saved once you sign in or create the account.
  - Under the card, three reasons to have an account: saved trips with earlier versions, any device, private until shared.
- Unchanged: validation, CSRF, show password, forgot password, Google sign-in when configured, and the `?next=` hand-over.
- Checked at 375 px and 1280 px. 28 account browser tests and 38 planner/usability tests pass.

## Checkpoint: pages and tabs open at the top (17 December)

- Changing pages already scrolled to the top (`RouteFocus`). The planner then scrolled itself 320 px down to its question card on first load. It now does that only for Next/Back between steps.
- Checked live: every itinerary section tab (Costs, Flights, Hotels, Packing, Itinerary) opens at 0 px from 900 px down. A test in `usability.spec.ts` covers pages and tabs.
- After a build, the page still deliberately lands on the itinerary table (`#trip-preview`).
- Test note: PHP's built-in server on Windows handles one request at a time (`PHP_CLI_SERVER_WORKERS` is not available there). A slow offline journey lookup therefore held up chat proposals and saves in tests. `quickJourney(page)` in `tests/frontend/helpers.ts` answers that lookup at once for the chat suites.
- Still open: /example opens the finished Rome trip without asking for a departure city. Only the guided "Use the Rome example" asks for one.

## Checkpoint: "make it cheaper" works, and finished AI jobs no longer block edits (17 December)

- `edit_search.cheaper_swap` handles "make day N cheaper", "cheaper", "save money", "free places", "over budget". It does not handle "set the budget to …".
  - It swaps at most two paid, unlocked sights on that day for usually-free places nearby: within 1.5 km, else 2.5 km.
  - The places come from the same candidates (OpenStreetMap/Wikidata discovery, or the curated catalog).
  - "Usually free" means the source says free, or the place's own name is a square, church, park, fountain, viewpoint or street. A description is not enough: a temple inside the Roman Forum sounds free but needs the Forum ticket.
  - The free place takes the old stop's time slot; lunch and every other stop keep their times.
  - The message names each swap and the estimated ticket saving, e.g. "Colosseum → Church of the Gesù … about EUR 16 less in estimated tickets". When nothing fits it says so, or that the free places nearby are already in the trip.
- `test_edits.py`: "Make it cheaper" is no longer expected to be refused. Swapped-in places must be free per the source or their name.
- PHP `ai_jobs.php`: the limit of 8 AI jobs per session counted finished jobs for 15 minutes, so a busy editor was blocked ("Several AI requests are already active"). Jobs read as succeeded, failed or cancelled are now marked finished and don't count. The per-IP limit (PLANNING_LIMIT per 10 minutes) is unchanged.
- Second live run, after the time-slot fix: lunch and every other stop kept their times. One pick was still wrong: Palatine Hill shares the Colosseum/Forum ticket. "hill" is no longer a free word, and palatine/acropolis/temple count as paid, both for estimates and for swaps.
- Live (Rome from Beirut, EUR 60 budget): the header said "About EUR 80.00 over your EUR 60.00 budget". "Make day 1 cheaper with free places" proposed Colosseum → Church of the Gesù. The time-slot fix is covered by tests; it was not seen live because of the job limit above.

## Checkpoint: breakfast is a breakfast place (17 December)

- `day_frame.frame_days` now leaves out map "cafés" whose name or description says pizzeria, burger, kebab, sushi, ramen, steak, grill, wine bar, cocktail, pub or brewery. Ice cream, juice, bubble tea and shisha were already left out. Tested in `test_day_frame.py`.

## Checkpoint: sign-up asks to confirm the password; 8-character minimum (17 December)

- The owner asked for a "Confirm password" field on create-account, a minimum of 8 characters (was 12), and no "a short phrase works well" hint.
- The minimum is 8 in both places: PHP (`auth.php`, `password_reset.php`) and the pages (`AuthPage.tsx`, `PasswordReset.tsx`). The 72-byte bcrypt maximum is unchanged.
- The confirmation is checked in the browser ("The passwords do not match.") and never sent to the server. Show password reveals both fields.
- Browser tests fill the confirmation on sign-up forms; account-entry also checks a mismatch. 71 account/planning browser tests pass.

## Checkpoint: scrolling fixed for good, and Clear details stays in view (17 December)

- The owner said scrolling was still wrong. The cause: clicking the link for the page you are already on did nothing. Examples: a tab clicked again, "Current trip" while on the itinerary, "Plan a trip" while planning. React Router treats that as a replace with the same address.
  - `RouteFocus` now scrolls to the top whenever the address stays the same and there is no #section.
  - Changing the day (in-page state) does not jump. "Ask for a change ↓" still goes to the chat.
- Planner steps (Next, Back, the steps bar) now open at the very top, not at the question card. A newly built trip opens at the top of the page instead of at `#trip-preview`.
- On the planner, "Clear details" scrolled away because only the summary card was sticky. Now the whole side panel (`.wizard-outline`) is sticky on desktop; on narrow screens it stays in the normal flow.
- Checked live at 1024 px and 375 px. `usability.spec.ts` covers tabs clicked again, the section link, and Clear details staying in view. 90 planner/itinerary/account browser tests pass; the known flaky real-ai test passes on rerun.

## To do (owner, 17 December): the AI searches the internet for prices and hours (big upgrade)

- The owner wants the AI to search the web the way a travel agent does, not rely on Wikidata, which rarely lists fees.
- Use free Gemini with **grounding with Google Search**. For each stop, ask for the current adult entry price and opening hours; for restaurants, the price range. Take the answer only with the pages it came from.
- Show the found price with its source and date, e.g. "EUR 18 · found on coopculture.it ↗ (17 Dec)". Never present it as guaranteed, and never invent a price when nothing is found.
- If the search finds nothing, fall back to the current labelled estimate (`pricing.py`). The same search can add opening-hours and closure warnings.
- Free only: check the current free daily limit for search grounding first. Cache results per place (for example 30 days) so each place is searched once, not on every trip. No paid fallback. Keep the non-sensitive-data notice: send only place names and city, never traveller details.
- Done when: a fresh trip shows sourced prices on well-known sights, the costs and totals use them, unknown places still show estimates, tests cover found / not found / quota reached, and it has been checked live.

## Checkpoint: prices found on the web (17 December)

- Gemini Search grounding is not free for this project (tested; see docs/free-ai-options.md). The owner chose a free search service: Tavily, 1,000 searches a month.
- `ai_service/price_search.py`:
  - It searches up to 6 paid-looking sights per build, and one free Gemini call reads the results.
  - Only the result's own URL is used as the source; results are cached per place.
  - It runs after `frame_days` in both build paths. It replaces only blanks or our own estimates, never a listed price.
- The day view labels these prices "found online" instead of "estimate".
- Tests: `test_price_search.py` covers found, free, not found, a bad source number, the allowance used up, no AI, the cache and listed prices kept.
- **Pending (owner):** create the free Tavily key and add `TAVILY_API_KEY` to `.env.ai.local`. After that, check it live (not done yet). Prices for stops added later by chat use the cache when available, otherwise estimates.

## Checkpoint: ready-made trip guides done (17 December)

- **Guides** link in the header. `/guides` lists our guides with a city search and a length filter (1–2 days / 3 days or more). `/guides/:slug` shows the photo, the interests, an estimated total (sights, meals and local travel, labelled as estimates; flights and the hotel are not included), the build date and the full day-by-day plan.
- **Use this trip** asks for the departure city and the first day (both required; the date must be today or later). It looks the city up again, so the trip uses this installation's records, then copies the guide into the traveller's own trip: new id, the days moved to the chosen dates, and the origin set, so Getting there shows the way from that city. From there, written changes, locks and saving work as on any trip.
- **Content:** 7 guides (Rome 3, Paris 3, London 2, Istanbul 3, Tokyo 3, New York 3, Beirut 2), built with our own AI pipeline (real places, checked walks, server validation). Nothing comes from Wanderlog. Stored as static files in `frontend/public/guides/`. Rebuild with `node scripts/build-guides.mjs [slug…]` while the app is running. Guides never keep anyone's origin, locks or journey.
- **Bugs found while building, and fixed for every trip:**
  - New York crashed ("Unknown format code 'd'"): times can be fractions of a minute. All clock helpers now round.
  - A day whose walk crossed a river failed the whole build ("A walking transfer exceeds the selected limit"). The day is now split at that walk (`trim_long_walks`), keeping the must-see part.
  - Arches, obelisks, columns and gates are now usually free (the Arch of Constantine showed 16 EUR).
- Tests: `tests/frontend/guides.spec.ts` (list, filters, axe, validation, use as own trip, missing guide), plus Python tests for the split day, fractional clocks and the free arches.
- **Done since (17 December):** "a sushi place for dinner" now works; see the next checkpoint. Was: `meal_swap` only changes lunch; the edit runs with breakfast and dinner removed, and they are picked again afterwards. Next small task: honour a cuisine for dinner or breakfast in `around_edit` (pick a matching place near the day's last or first stop).

## Checkpoint: cuisine for dinner or breakfast (17 December)

- "Sushi for dinner on day 2" or "Italian breakfast" now changes that day's dinner or breakfast to a real matching place, near where the day ends (dinner) or near the hotel (breakfast). `edit_search.framed_meal_swap` runs in `day_frame.around_edit` before the meals are stripped, so the AI no longer reads it as adding a sight. Times, sights and other days stay; a locked meal is left alone.
- Checked live on the Tokyo guide: CoCo ICHIBANYA became Sushi no Midori (6 min walk from Hanegi Park), then applied.
- Known limit: a later written change to the same day picks dinner again. Lock the dinner to keep it.

## Checkpoint: Live Trip Mode (17 December)

- `/today` and a **Today** tab, shown first only while the trip is on (in the destination's time zone). Before the trip it says how many days are left; after the trip, that it has ended.
- It shows the local time and today's forecast, the stop on now (until when), and the next stop with "Leave in 25 min (by 10:20)". The leave-by time is the start, minus the way there, minus 5 minutes.
- "Directions from here" opens Google Maps walking directions from the traveller's location. It goes to the stop, to the hotel for "Back to…", or to a meal place by name.
- Today's stops are marked Done / Now / Next and refresh every 30 seconds. Quick changes (I'm tired, It's raining, Make today cheaper, Something else) open the chat on today's day with the request written in.
- `frontend/src/planner/live.ts` holds `today()`, `todayIn()` and `countdown()`. Home's Today card uses the same clock and opens /today.
- Checked live (Rome trip starting today at 19:30: dinner now, back to the hotel next with directions; "I'm tired" opened day 1's chat) and at phone width. Tests: `tests/frontend/today.spec.ts` (time logic, time-frozen Today tab with axe, quick change, hidden before the trip).
- Not done: alerts or notifications (the page must be open), and live public transport times.

## Checkpoint: email confirmation (17 December)

- New accounts get a "Confirm your Itinerary email" link. Like password resets, it is a random token stored only as a SHA-256 hash, and it works once for 48 hours. It is sent through the existing mailer: the local outbox in development, Resend when configured. A failed send never blocks sign-up.
- Until the link is opened, a sand-coloured banner reminds the traveller, with "Send a new link" (at most 3 an hour; a new link replaces the old one). The account page shows "confirmed" or "not confirmed yet". Nothing is blocked. The banner only appears when email is set up on the site.
- `/verify-email#token=…` confirms the address and drops the token from the address bar.
- Google sign-in and a completed password reset count as confirmed. The migration marks accounts made before this as confirmed.
- Also fixed: after signing in or up, the session kept the user but lost the site settings (Google client and email availability) until the next reload. The reply is now merged into the session.
- Checked live: sign-up, banner, new link, old link refused, new link confirmed, account page shows "confirmed". Test: `password-reset.spec.ts` "a new account is reminded…".
- For the live site the owner still needs a mail sender (Resend free tier: `MAIL_TRANSPORT=resend`, `RESEND_API_KEY`, `MAIL_FROM`).

## Checkpoint: opening hours from OpenStreetMap (17 December)

- `ai_service/hours.py` reads the common OpenStreetMap `opening_hours` forms: 24/7, day ranges and lists, several time spans, "off", and hours past midnight. Unmentioned days count as closed, as the OSM rules say. Anything unclear (public holidays, months, sunrise, comments) is "unknown" and never "closed".
- Breakfast, lunch and dinner (when the trip is built, and with chat meal swaps) skip places whose listed hours say they are closed at that time on that day. When the hours confirm the place is open, the note gives them ("OpenStreetMap lists the hours as Mo-Su 08:30-22:00; confirm before you go"), a sentence that stays true on any date. Otherwise it still says to check.
- Checked live by re-choosing the Rome guide's meals: 4 of 9 had listed hours, all open at the planned time.
- Tests: `test_hours.py` (forms, after midnight, unknown never closed, the note) and a closed pizzeria being passed over for lunch.
- Sights got OSM hours later the same day (see the sight-hours checkpoint below).

## Checkpoint: opening hours for sights (17 December)

- Sights from Wikidata now get their OpenStreetMap hours when they are listed (`hours.sight_hours`, called after the day frame in both build paths). Each sight is searched by name next to its location with the existing rate-limited Nominatim search, and only a result with the **same Wikidata id** counts. That is at most 12 lookups per trip, cached per place, and skipped when the service is busy. The public Overpass server was tried first, but it refuses automated use when busy.
- The planner writes only the plain listed hours into the notes: "OpenStreetMap lists the hours as …; confirm before you go." The itinerary page (`frontend/src/planner/hours.ts`, the same rules as the Python parser) checks them against the day and times it shows. It says "Open then, per OpenStreetMap (…)" or shows a red "May be closed at this time" warning. That stays right when a guide moves to new dates or a chat change moves a stop.
- Real finding: the Paris guide's Musée d'Orsay is closed on Mondays; a Monday start now shows the warning. The 7 guides were refreshed with listed hours (9 sights). Guide copies turn any old weekday warning into the plain hours line.
- Tests: Python (Wikidata matching, same-name places never lend hours, cache, busy service) and `guides.spec.ts` (parser, Monday warning, Tuesday open).
- Next idea: a chat request "swap the closed museum to another day" could use this.
- Follow-up (same day): the "May be closed" warning has "Swap it for another place ↓". It writes "On day N, replace X with another sight nearby that is open on Mondays" (the right weekday) into the chat. The chat now takes a written request each time such a link is followed, not only on first load. Stops added by a chat change get their listed hours too (`reframe` runs `sight_hours`). Checked live: Musée d'Orsay (closed Mondays) → Petit Palais (also closed Mondays; the warning showed) → with the weekday named, Tuileries Garden.

## Checkpoint: Near you on the Today page (17 December)

- The Today page has **Near you**: Coffee, Food, Pharmacy, Toilets, Cash, Shop. A button asks the browser for the traveller's location (only then), sends it once through `POST /api/nearby` (PHP checks it and rounds it to 5 decimals, limited to 30 per 10 minutes, nothing stored or logged), and the AI service (`ai_service/nearby.py`) searches OpenStreetMap with the rate-limited Nominatim search.
- Results must have the right OpenStreetMap **type** (not just a matching name) and be within about 1.2 km. At most 6 are shown, closest first, with places listed as closed moved last. "Listed as open now / closed now" comes only from listed hours (same parser as the itinerary); otherwise it says "hours not listed". Each result has walking directions. Distances are straight-line estimates, and the page says so.
- Real check near the Louvre: 6 pharmacies with distances and listed hours; unusual hours ("Su unknown") are treated as unknown, not as closed.
- Tests: `ai_service/tests/test_nearby.py` and `today.spec.ts` (the location is not used until asked, the request body, the results, directions, axe, and the server refusing unknown kinds). Full browser suite: 144 passed + 1 known flaky test that passes alone.

## Checkpoint: offline trip and installable app (17 December)

- "Keep offline" in the itinerary tools (signed-in users) stores one trip in `localStorage` (`itinerary.offline`, `frontend/src/planner/offline.ts`). It is updated when that trip changes, replaced when another trip is kept, and removed by the button or by signing out. The status text warns that anyone using the device could see it.
- When the session check fails (no connection), `App` shows `pages/OfflineTrip.tsx` for every route: "You’re offline", when the copy was kept, today's now/next, and the read-only itinerary (listed-hours warnings still work). "Try to connect again" re-checks.
- Production builds only: `frontend/public/sw.js` keeps the app page (network first), the hashed `assets/` (cache first) and other static files (network first). Nothing under `/api/` is touched. `manifest.webmanifest` and `icons/` (192, 512, maskable, apple-touch) make it installable. It respects `VITE_BASE_PATH`.
- Checked for real: built app (`vite preview` on 5190, launch entry `itinerary-build`), trip kept, both servers stopped, page reloaded → the offline copy opened from the cache with 7 stops.
- Tests: `tests/frontend/offline.spec.ts` (keep, offline view + axe, reconnect, remove, sign-out clears it; manifest, icons and worker served).

## Checkpoint: CI failures (17 December)

- Three browser tests had failed on every GitHub run since mid-December while passing locally (Windows + Edge vs Linux + Chromium):
  - `curated` routing failure: two alerts on the page (the getting-there panel had its own). The assertion now targets the route check's message.
  - `usability` Clear details: the sticky planner summary could be taller than the screen, pushing the button out of view. That was a real bug on short screens. The summary now scrolls inside a panel capped to the screen height, and the test also checks a 420 px screen.
  - `password-reset` timed out with no step named. Actions now have a 15 s limit (`actionTimeout`) and CI uploads `test-results/` (screenshots and traces) on failure, so the next run shows the cause.
  - The CI traces then showed the causes. `password-reset`: the test typed into the sign-in form's email field before the page changed to the reset form (a test race on the slower runner); it now waits for the reset heading. `usability`: `/api/session` waited because PHP's built-in server handles one request at a time and a slow earlier request held it. Running PHP with `PHP_CLI_SERVER_WORKERS=4` broke 8 other tests on CI (parallel requests within one session), so it was reverted; the planner test now allows 20 s for the first load instead.

## Checkpoint: budget impact of chat changes (18 December)

- From the owner's 17 December brief ("going over budget… must say so clearly and offer a cheaper alternative"). Every chat proposal now has a budget line under the before/after table (`BudgetLine` in `TripChat.tsx`, `budgetChange` in `model.ts`):
  - "This adds about EUR x and puts the trip about EUR y over your EUR z budget." (highlighted);
  - "This adds about EUR x. The trip stays within budget, with about EUR y left.";
  - "This saves about EUR x";
  - plus "N new prices are not known yet and not counted."
- After a change that takes the trip over budget is applied, the chat offers "Make day N cheaper to make up for it". N is the priciest other day (`priciestDay`), so the requested change stays. The Costs page's over-budget warning links to the chat with "Make day N cheaper with free places" for the priciest day.
- Live check (Rome guide, Gemini Free): "Make day 2 cheaper with free places" → Palazzo Farnese swapped for Church of the Gesù, "This saves about EUR 16.00." (A Castel Sant'Angelo request got an invalid Gemini reply and was refused safely.)
- Test: `tests/frontend/budget-impact.spec.ts` (fixed planner reply: over-budget line, axe, the follow-up request after applying, the Costs link).

## Owner decision (18 December): hosting on hold

- The owner put hosting on hold until they say otherwise. Don't prepare or suggest deployment. Keep building features that run locally and need no new keys.

## Checkpoint: full UI/UX redesign (18 December)

- The owner's 18 December brief asked for a complete redesign: a richer palette, modern type, a distinctive logo, a Home hero with real travel photos, a looping video of the app in place of the static screenshot, "Not sure where to go? Explore existing itineraries" in place of the closing band, autosave in place of the "Saved to account" button, and a redesigned itinerary, map, costs, flights, hotels and editing. **It supersedes** the earlier rules to keep the forest-green palette, plain typography and logo, and the 17 December rejection of Explore suggestions (the cards show the existing trip guides, with real days, stops and estimated costs, nothing invented).
- Design system (`app.css` `:root`): deep teal `--brand #0c5a5f`, terracotta `--accent #e2603a` (text and buttons use `--accent-strong #b94526` for contrast), sun `#f2b544`, night ink `#10222b`, warm paper `#fbfaf6`. Headings use Bricolage Grotesque, text Instrument Sans (both OFL, from `@fontsource-variable`). 10 px corners instead of pills. Animations stop when the visitor asks for reduced motion; browser tests run with reduced motion so axe checks the finished page.
- Logo: `LogoMark` in `components/Layout.tsx`, a route from a start ring to a terracotta destination, used in the header and footer, and in `favicon.svg` and the app icons.
- Home: the hero keeps the three-frame photo layout, and each frame cross-fades to its next destination in turn (`HeroPhotos` in `pages/Home.tsx`; one frame changes every 2 s, so each photo stays 6 s; no Pause button, by the owner's choice; still photos for reduced motion). Nine photos, three per frame: tall frame Istanbul, Rome, Eiffel Tower (portrait); small frames Beirut, New York, Hallstatt and Tokyo, London, Cappadocia. Each photo has a focus point so its subject survives the crop; on phones only the tall frame shows, made taller so the Eiffel Tower fits. Paris (Pont Alexandre III) was dropped (mostly sky and water) and a Lofoten aurora photo was rejected by the owner as unnatural: prefer natural daylight scenes. The Eiffel Tower, Hallstatt and Cappadocia photos are CC0 from Wikimedia Commons (downloaded with the owner's approval, 18 December), recorded in `photo-credits.json`; the demo video next to the three steps; four guide cards (photo, days, stops, estimated cost); features; questions.
- Demo video: `frontend/public/images/home/demo.webm` and `demo-poster.jpg`, recorded from the real app by `node scripts/record-demo.mjs` (with `npm run dev` running; set `PLAYWRIGHT_CHANNEL=msedge` here). It uses the DevTools screencast and the browser's own MediaRecorder, so no ffmpeg is needed. Re-run it after visible changes to the planner or itinerary. On Home it loads when scrolled near, loops muted, has a Pause button, and shows the still frame for reduced motion.
- Autosave (`planner/context.tsx`): a signed-in traveller's trip saves 1.2 s after a change. The header shows a turning ring ("Saving…") that becomes a check ("Saved"); a failed save shows "Not saved" with Try again and Save as a new copy; a trip deleted while open is not saved back until "Save again". Guests still see "Sign in to save trip". Tests use `savedNow(page)`.
- Itinerary: stops sit on a dotted route line with numbered markers, the walk to each stop shown on the line, times aligned with names; day tabs; a larger cover; the change box is one composer; Costs has a dark totals card; hotel picks are numbered with gold stars and loading placeholders; the map route is a dotted teal line and the selected stop turns terracotta.
- Sign in / Create account: **no photos and no benefit lists** (owner, 18 December, repeated). One centred card: a segmented Sign in / Create account switch whose active tab is solid brand teal (matching the buttons; the owner rejected near-black beside teal), a teal top edge, darker input borders and a large title only (the subtitle lines were removed). The owner found the earlier pale version "washed"; keep these pages high-contrast.
- Removed at the owner's request (18 December): the hero fact bullets, the Day 1 card on the hero photos, and the Photo credits page and footer link. Five photos are CC BY / BY-SA, so `photoCredit()` in `home/city-photos.ts` puts the photographer and license in each photo's hover text; to drop that too, replace those photos with CC0 ones. Footer logo: `.footer-brand` uses `auto 1fr` columns so the tagline no longer stretches the gap between the mark and the word.

- Colour consistency (owner, 18 December): every primary button and selected state is brand teal. Start planning is no longer terracotta, and the selected day tab is teal (the demo video was re-recorded).

## Checkpoint: trip pages, My trips, Account (18 December)

- Today: the next stop is a solid teal card (white text, white Directions button); on wide screens the day list sits beside "Change today" and Near you; before the trip a large countdown ("9 days to go").
- Flights fills "Flying from" with the city the traveller set off from (`preferences.origin`, city part only), so Beirut's airport is offered at once.
- Packing: a progress bar, grouped checklist with per-group counts and a loading skeleton. One request per trip content (autosave version changes no longer refetch). AI tips wait at most 8 s (`TIPS_DEADLINE` in `ai_service/packing.py`), then the rules list is used, so the PHP 10 s limit is never hit. Weather lookups are cached in memory (forecasts 1 h, history 1 day).
- My trips marks the open trip ("Open now", "Continue planning"); Account shows initials and trip totals; a new 404 page. Trip tabs scroll the open section into view on phones. The planner's Review step uses the full width instead of repeating the side summary.
- Departure city on `/example`: no change needed. The itinerary already asks "Where are you travelling from?" (`GettingThere`) when the trip has none.

## Checkpoint: evening plans after dinner (18 December)

- After dinner, `day_frame.frame_days` adds one optional `frame-evening` stop: a named OpenStreetMap place within 0.9 km of the restaurant, a viewpoint first, then a square (`place:square` / `highway:pedestrian`). If the traveller wrote about nightlife (bars, cocktails, pubs, live music, jazz) a bar comes first ("Drinks at …"). It lasts 45 min (60 for a bar), ends by 22:30, is skipped on departure days, and the way back to the hotel starts from it.
- Skipped when the day style or exclusions ask for quiet evenings ("Evenings free", "early nights", "no evening"), or when the written exclusions name the kind of place ("viewpoints"). Places listed as closed at that hour are passed over.
- Costs: a square is 0.00 ("Public square, free to walk"); a viewpoint or bar price is left unknown, never invented. The note says it is optional.
- Live check (Rome, real OpenStreetMap): dinner at Gandhi 2 19:00–20:30, then "Evening walk to Piazza del Quirinale" 20:40–21:25 (8 min walk), then back to Dei Borgia Hotel.
- Tests: three in `test_day_frame.py` (closest viewpoint, square fallback and nightlife bar, quiet evenings and exclusions). Browser tests run with `DAY_FRAME=0`, so they are unchanged.

## Checkpoint: multi-city trips (18 December)

- The planner's first step has "+ Add another city" under the dates: up to three more cities, each with "Days there"; the first city gets the rest (at least one day). A line shows the split ("Rome: 3 days → Florence: 2 days. The day you change city includes the journey."). Each further city is looked up like the destination when the traveller presses Next; Review shows a Route row. Not offered for the Rome example.
- Stored in `planning.preferences.cities` as `[{destination, days, stay?}]`; the trip's destination stays the first city, so the database and accounts are unchanged. PHP `valid_cities` (plans.php) reloads every city from the `destinations` table on save and before planning (planning.php, ai_jobs.php), so the browser never sets a city's coordinates; it refuses unknown ids, repeats and splits that leave the first city no day. Shared trips show the cities but not their hotels.
- Building (`ai_service/multi_city.py`): `segments` makes one request per city with its own dates and a budget share by days; each goes through the full one-city pipeline (sources → filter → groups → checked walks → AI assembly → validation → meals → hotel for that city). `join` joins the days, keeps the trip's own dates, budget and arrival/return times, records each city's hotel, and titles the trip "Rome and Florence". AI jobs get 150 s more per further city (at most 660 s); the browser waits up to 12 min.
- `day_frame` now works per day (`city_of_day`): breakfast near that city's hotel, the way back to it, and on the first day in a new city: check out of the last hotel at 09:00, "Train or coach to Florence" or "Fly to London" (door-to-door estimate from `leg_between`: rail speed by distance, or airport time plus flight; labelled "estimate, not a timetable", fare to confirm, nothing booked), check in, then that city's visits. Arriving between 11:30 and 14:30 puts lunch first. The return flight is fitted from the last city. This is rebuilt after every chat change like breakfast and dinner.
- Itinerary: the header shows "Rome → Florence", day tabs and day headings name the city, the hotel card lists each city's hotel, Hotels lists "Hotels in your other cities".
- Live check (Gemini Free, real sources): Rome 3 days → Florence 2 days built in about 3.5 min; day 4 checked out of Hotel Chapter Roma, travelled to Florence, checked in at Rodo Hotel, Uffizi, dinner by the Arno, evening walk to Belvedere sull'Arno.
- Known limits (first version): weather, packing and the Flights page used the first city; hotel changes and picks were for the first city only. All fixed in the next checkpoint.
- Tests: `test_multi_city.py` (split, validation, legs, join and travel day, lunch first) and `tests/frontend/multi-city.spec.ts` (form, error, payload, city on day tabs, saved and reloaded by the server, forged and greedy cities refused, axe on the city fields).

## Fix: chat changes lost to an autosave (18 December)

- A chat change asked for while the trip was autosaving was thrown away ("Your itinerary changed…" or silently on Apply), because saving gives the trip a new version object and the chat compared objects. The planner context now counts real edits (`revision()` in `planner/context.tsx`: every `setPlan` from the app and opening another trip; save responses do not count). The chat checks that count when the reply arrives, on Apply and on Undo, and applies the change on top of the newest version stamp. Found by `guest.spec.ts` / `account-entry.spec.ts` failing locally on timing.
- The working trip is also written to session storage on `pagehide`, so a reload straight after a change keeps it.

## Checkpoint: every page follows every city (18 December)

- **Weather:** `usePlanWeather(plan)` (planner/weather.ts) asks `/weather` once per city for that city's own days and joins them; each day carries its city and whether it is a forecast or a past year. A city whose weather fails leaves only its days out. Today uses the weather, city and hotel of the city you are in that day.
- **Time zones:** `today()` (planner/live.ts) and the calendar export use the time zone of each day's city, so a move to Istanbul switches the clock.
- **Packing (`ai_service/packing.py`):** `_weather` fetches each city's days separately (`city_of_day`). Reasons name the city ("Rain on 2 of 5 days in Florence", "Highs up to 31° in Seville"). Trips through several cities add "A bag you can carry on a train or plane", "Every hotel's address and booking", and, when the cities' highs differ by 7° or more, "Clothes for both warmer and cooler cities" with each city's high. The AI tips get the list of cities. The page header says "Based on the forecast in Granada and Seville".
- **Flights:** "Every journey on this trip" (`components/TripLegs.tsx`): home → first city, each move between cities (flight or train/coach, from the travel day's entry), last city → home, each with its date. Flights open Google Flights one way, plus Kayak and Skyscanner when both airport codes are known; ground legs open Google Maps transit directions. The journey selector starts at One-way for these trips.
- **Getting there (`getting_there.py`):** the flight out is one way, and a "Going home from Seville" list gives the options from the last city on the last day (`home` in the response; PHP cleans both lists the same way).
- **Hotels:** one section per city (`cityPlan` in planner/cities.ts gives each city's days, hotel and check-in/check-out dates). Each has its hotel, budget picks for that city (`/hotels/pick` takes `city`; Python `city_part` searches around that city's own stops), best area and booking links for its own nights. A final city reached on the last day shows "no night to book". Choosing a pick opens that city's first day with "I'm staying at X in Seville".
- **Hotel changes by chat:** `change_stay` takes `day_number`; the city named in the request ("… in Seville") or else the day's city gets the new hotel, and only that city's days move. PHP accepts a change of exactly one hotel (the trip's or one city's) and nothing else.
- **Costs:** a "By city" table (days, known cost, cost a day, missing) and the city name on each day in "By day".
- **Names:** My trips, Home's Your trips and the shared page show "Granada → Seville"; My trips search matches every city.
- Tests: Python packing (2), hotels (1), stay change (2), getting there (2); the multi-city browser test now covers per-city weather, packing header, Flights journeys, Getting home, Hotels sections, a Seville hotel change by chat and By city costs.
- **Fixed:** a chat change on a day in a later city looked for replacement places in the first city (`catalog_edits.candidates` and `edit_search` now use that day's city, `_day_destination`).
- **Itinerary route strip:** above the day tabs, "Beirut ✈ Granada · 2 days 🚆 Seville · 1 day ✈ Beirut"; each city opens its first day. The printed itinerary and the text export name each day's city.

## Checkpoint: a change keeps the day's meals (18 December)

- Before: any chat change to a day picked that day's breakfast and dinner again, so a new restaurant appeared after an unrelated change (the known limit noted under the evening checkpoint).
- Now `around_edit` passes the day's previous meals (`meals_of`) to `reframe`/`frame_days` as `prefer`. If the old café or restaurant is still among the fitting options (near the new last stop, not closed that day, not already used), it is kept and re-timed; otherwise one is chosen as before. A request about the meal itself (dinner, restaurant, eat, food, cheaper; breakfast, café, coffee, morning) drops the preference for that meal. Locks still work as before.
- Test: `test_a_change_keeps_the_days_meals_when_they_still_fit`.

## Checkpoint: no empty days in a compact city (18 December, live check)

- Live build (free Gemini, Beirut → Rome 2 days → Florence 2 days, 28–31 Dec) left Florence's second day completely empty. Two causes, both fixed:
  - `geographic_groups` (discovery.py) stops adding day centres when every place is within 0.75 km of the first, so Florence's compact centre became one zone and day 2 had nothing. Now, while there are fewer zones than days, the biggest zone (at least four places) is halved along its longer side.
  - The AI sometimes picks too few places. `top_up` (generation.py) adds places from the same source list, in its own order, up to about two main stops a day; never food (lunch and dinner cover it) and never anything excluded.
- After the fix the same build gave Rome: Colosseum + Roman Forum, then San Luigi dei Francesi + Church of the Gesù; Florence: Uffizi + Palazzo Vecchio after the train, then the Cathedral + Loggia del Mercato Nuovo. Each day had its own forecast (Rome 13°/4°, Florence 7°/−3°).
- Live packing named the cities ("Lows down to −3° in Florence"); Hotels showed picks per city with each city's chosen hotel marked.
- A hotel change written as "I'm staying at X in Florence" failed the map search because of "in Florence". The city name is now taken out of the search text (the search is already limited to that city); "Hotel Machivaelli Palace" then resolved on OpenStreetMap.
- Tests: `test_a_compact_old_town_still_fills_every_day`, `test_too_few_chosen_places_are_topped_up_from_the_same_sources`.
- Added the text change "Fill my free time" (also "add a place nearby"). It adds the closest listed place within 2 km of the day's last visit that is not yet in the trip, not food and not excluded. It only works while the day is under its pace cap; a full day gets a reply explaining that the free time is intentional and suggesting “replace … with …”. Test: `test_filling_free_time_adds_the_nearest_listed_place_not_yet_planned`.
- "Fill my free time" runs before the AI path, so the answer is the same with or without the free AI (checked live: the Rome example's day 1 at its pace of 3 got the explanation instantly).
- Fixed: a chat change on a plan made without breakfast and dinner (the Rome example, older trips) added a dinner and a free-time block the preview table never showed, so removing an €18 museum read "This adds about EUR 4.00". `around_edit` now rebuilds meals only on plans that had them; the lock guard still runs for every plan. The same removal now reads "saves about EUR 28.00" (the museum plus the €10 taxi leg into lunch, whose route changed and is now "to confirm"). Test: `test_an_edit_never_adds_meals_to_a_plan_made_without_them`.
- Fixed: a multi-city trip that starts where the traveller lives (Rome → Milan, from Rome) now still shows "Going home from Milan"; the early "already there" answer used to drop it. Also fixed a crash in the way home when trains or buses apply (the last city had no country name for the Rome2Rio link). Test: `test_living_in_the_first_city_still_shows_the_way_home_from_the_last`.
- Fixed: Florence breakfast "Для завтрака" (an OpenStreetMap entry named only in Russian). Places from local search whose only name has no Latin letter are skipped in countries whose own script is Latin; countries written in other scripts (Japan, Russia, Lebanon and others in `NON_LATIN`) keep their local names. Test: `test_a_place_named_only_in_a_foreign_script_is_skipped`.
- The free-time row now matches the pace: on a day with room it says “Write ‘Fill my free time’ to add a place nearby”; on a day already at its pace it says the time is free on purpose (it used to invite a change the planner would then refuse). Test: `test_free_time_suggests_filling_it_only_when_the_pace_has_room`.
- Fixed: the Flights page's journey list no longer shows a "Rome → Rome" leg when the traveller lives in the first or last city.
- Live Lisbon 2 → Porto 2 build: Belém and Porto's last day had one sight each, then 5+ hours of free time. Belém lies 6 km out, so it forms its own day; `top_up` now also gives any day-zone with a single sight the nearest unused listed place within the day's walking radius (same rules: no food, nothing excluded, free only on a zero budget). After the fix: Jerónimos Monastery + Belém Palace; Palácio da Bolsa + Church of São Francisco. Test: `test_an_outlying_area_with_one_chosen_sight_gets_a_listed_neighbour`.
- Phone check (375 px) of the live Lisbon → Porto trip: Hotels and Flights fit with no sideways scroll. Fixed: the hotel pick number floated mid-card when the card wrapped; it now sits beside the hotel name. Fixed: the flight legs had only Google Flights when the traveller's home was a typed city ("Beirut"); they now use its main suggested airport, so Kayak and Skyscanner open BEY → LIS and OPO → BEY.
- Note: `text-edits-flights.spec.ts:198` (fake clock + 20-minute fast-forward) can time out in heavy local parallel runs; it passes alone (3/3) and on CI.
- Fixed: a day titled "Around wine lover bairro alto" (an OpenStreetMap name typed all in lower case). Local place names written entirely in lower case are now capitalised word by word; mixed-case names are left as they are. Test: `test_a_name_written_all_in_lower_case_is_capitalised`.

## Owner request (18 December): USD by default, skippable leave-out step

- New trips start in USD (the Currency field, the empty draft and the money formatter's default); the Rome example stays in EUR. Any currency can still be typed.
- "Things to skip" has a Skip button next to Next: it clears the answer and goes to Review. Test: `the leave-out step can be skipped` (unified-planning.spec.ts).

## Audit (18 December): design, copy, code, accessibility and SEO

- SEO: a sharper meta description (what you get, free, no account), Open Graph and Twitter tags, a description per page (Home, Plan, Guides, Example) set on navigation, and `public/robots.txt` keeping private pages (account, my trips, password reset) out of search. No og:image or canonical URL yet: they need the real domain, and hosting is on hold.
- Copy: the hero subheadline now leads with what the traveller gets and says "Free, no account needed". The headline and "Start planning" button stay as the owner approved them; no bullets or cards were added.
- CSS: five rules that were declared twice (`.nav-link`, `.faq`, `.google-route-actions`, `.account-page`, `.hotel-pick-list`) merged, with the same result on screen.
- Already in place and checked: skip link, focus rings, one h1 per page, alt text for hero photos, lazy-loaded guide photos and demo video, reduced-motion stills.
- Hero photo: `rome-hero.webp` resized from 1600 to 1200 px (the other photos in its frame are 840–960 px) and re-encoded, 350 KB → 163 KB, with no visible difference. Pillow was installed into `.venv` for this (owner approved); it is not an app dependency.

## Accounts that seemed not to be saved (18 December)

- Owner report: "the profiles are never saved". The database had both of the owner's accounts (made with Continue with Google) and a saved trip. The real cause: an account made with Google gets an unusable random password, and Sign in had no Google button (Create account only, the owner's earlier choice), so a returning Google user could not get in.
- Owner decision: Continue with Google is now on Sign in too. Test: `an account made with Google comes back through Sign in` (google-sign-in.spec.ts).
- Password reset by real email (Resend) confirmed by the owner: the email arrived and the password was changed. A second Windows fix was needed: the certificate option had been passed through `...` array unpacking, which renumbers numeric cURL option keys, so it was never set.
- Right after, the local frontend server (Vite) crashed with a native Windows error (0xC0000409), and the launcher then stopped every part, so pages said "We couldn't connect" / "Failed to fetch". `npm run dev` now starts a crashed part again after a second (up to five times in ten minutes) and does not reopen the browser; `--test` runs still stop at once. Checked by killing the Vite process: a new one answered within seconds.
- Owner confirmed (18 December): Continue with Google on Sign in brings back the account made with Google. Still pending on the owner: Tavily key (tavily.com is blocked on the owner's network), hosting (on hold).

## Real entry prices for sights (18 December)

- Owner request: sight prices must be real, with no stop left without a price; meals and similar costs stay estimates. Tavily is blocked on the owner's network (also over a phone hotspot), and no free search API without a card was found (Gemini's search grounding is paid-only; Brave now needs a card).
- `ai_service/official_prices.py` (no key, free): a public square/street/bridge/fountain/viewpoint/beach/market by name → free; OpenStreetMap `fee`/`charge` tags; the official website from Wikidata P856 or OSM `website` (home page, up to four ticket/visit pages, contact details stripped) read by free Gemini, whose number must appear with its currency in the passage it names; "free for children / first Sunday" is never treated as free; without AI, the price right after "adult/full/intero"; then a Wikidata P2555 fee dated within two years. Archived copies and private addresses are never fetched. Cached 30 days (7 when not found) in `backend/storage/official-prices.json`.
- Builds (AI and discovery) use sights with a confirmed price first; a sight the traveller named is kept; unpriced sights only fill days that would otherwise be empty, and then show "Price not published by the venue; check on arrival" (no estimate). Edits price newly added stops the same way. The table column is now "Price", with "official price" linking to the page read.
- Live check: Florence 13 of 16 top sights priced (Uffizi EUR 26, Accademia EUR 23, Bargello EUR 12, Santa Croce EUR 10…); Lisbon 6 of 16; Rome 3 of 16, because Italy's state museum sites (Colosseum, Borghese, Castel Sant'Angelo) did not answer from the owner's network. A real 3-day Florence build showed every sight with an official price.
- Turned off in tests (`OFFICIAL_PRICES=0`).

## Everything in USD (18 December)

- Owner instruction: every amount in USD. The planner has no currency box (budget label "Total trip budget (USD)"; an older draft is moved to USD), the Rome example and all ready-made guides are converted at the app's own rates (Rome example total USD 180), future guides build in USD, server defaults are USD and the hotel budget line reads "$… a day". Official prices keep the venue's own figure in their tooltip; the amount shown is USD. Trips saved earlier in another currency keep it.

## No emoji icons (18 December)

- Owner asked to remove what makes the site look AI-made, fixed directly. Emoji used as icons (✈ 🚆 🚕 🍽 🏨 ☕ 🌙 🔒 👍 👎 ⌂ ✓) are replaced by one set of line icons (`Glyph` in components/Icon.tsx). CSS was already restrained (gradients only on loading placeholders). The owner's `npx unslop-anything` tool was not run: it is third-party code.

## Real flight tickets and hotel prices (18 December)

Owner asked that flights start from the airport of the city the traveller writes (Beirut -> Rafic Hariri, Madrid -> Madrid-Barajas), search a suitable real ticket and show it with its price, and that hotels show real prices too; no booking. Done with SerpApi's free plan (Google Flights and Google Hotels), key in `.env.ai.local` only. Itinerary "Getting to" box: up to three real fares with airline, flight numbers, times, stops, duration and Google link. Flights tab: auto-searches once for the saved departure city (Duffel still wins if it is ever connected). Hotels tab and checklist: total and nightly price for the trip's nights, matched by map position. 24-hour cache keeps use inside 250 searches a month (about 5 per new trip). PHP whitelists the new fields. Verified live: Beirut -> Paris 10-12 May 2027 showed USD 262 (TAROM via OTP), USD 697 MEA direct; Hôtel Louvre Bon Enfants USD 603 for 2 nights. Not done: the Flights tab searches the one arrival airport chosen, while the itinerary box searches the two nearest, so their cheapest fare can differ.

## Two searches a trip, price questions in the chat (19 December)

Owner: cut a new trip to 2 searches; let the traveller ask for a cheaper/faster flight or a cheaper/closer hotel, returning it when found and otherwise saying the current one is already the cheapest/fastest. Done (see docs/text-edits-and-flights.md). Also fixed: changing the hotel on guide/AI trips was always refused, because the official-price step repriced existing sights during the edit; edits now price only newly added sights, and `/v1/stay/change` has 25 s. Verified live on Beirut -> Paris: "Find a cheaper flight" -> TAROM USD 262 already the cheapest (no new search); "Find a cheaper hotel nearby" -> Lion d'Or USD 187/night, USD 114 less, applied; "closer to the Eiffel Tower" -> Pullman 7 min walk. Not done: flight answers cover only the trip's dates (no ±1 day search).

## Wanderlog comparison (19 December) — ideas only, nothing built

Owner asked to study wanderlog.com (explored as a guest on 19 Dec; no account; no content or design copied). Our own notes on what it does, for deciding what to build next.

**What it offers**
- Planner: trip list on the left, Google map on the right with numbered pins and per-day route lines. Each leg shows minutes, distance and a Directions link; each day shows its total. A row of nearby recommended places under every day, added with one click. Each stop: hours, photo, short description, add time, add cost, mark as visited, notes, checklists. Custom lists ("Places to visit", "Restaurants"); undo/redo.
- Place card (click a place): description, Google rating with review count, AI review summary, hours for each day, phone, website, links to Google Maps/Tripadvisor, ready-made "ask AI" questions (hours, entry fee, kids, wheelchair access).
- AI assistant: chat that writes an itinerary as text with place links; it does not fill the trip. 10 free messages, then paid.
- Hotels: up to ~150 results (Airbnb, Expedia, Google, Kayak), nightly and total prices, ratings, map price pins, filters (price, property type, class, rated 8+), sorting, and a per-site price comparison (Google, Expedia, Hotels.com, Booking.com, Priceline).
- Flights: no search. Only adding an already-booked flight (forward email, Gmail sync on Pro, or type airline and number).
- Budget: manual expenses, set budget, category breakdown, split costs between tripmates. Invite tripmates, trip journal mode, language picker (offered Arabic first in Lebanon), many public destination pages (best places, weather, months, Q&A, maps).
- Paid only: auto-fill day, route optimisation, export, attachments, Gmail sync. Guest flow keeps pushing sign-up; currency defaulted to LBP.

**Where we are ahead:** whole trip built automatically (named places, meals near the hotel, times, checked walks), text edits with preview, official sight prices, real flight search, chat for cheaper/faster flights and cheaper/closer hotels, USD throughout.

**Candidate features, best first (pending owner choice)**
1. Map beside the day schedule with numbered pins and route lines (ours is behind "Show map").
2. Full hotel search: many results, filters, map price pins, per-site prices (the Google Hotels `prices[]` list we already fetch; no extra searches).
3. Richer place cards: photos, hours per day, phone, website from OpenStreetMap/Wikipedia (free). Google ratings/reviews would use the 250 monthly SerpApi searches; do not show invented ratings.
4. "Nearby" suggestions under each day; a tap sends a text change request (keeps the text-only editing rule).
5. Arabic language.
6. Planning with friends and splitting costs (largest).

## Checkpoint 20 December: one desktop redesign, Rome example removed

- New palette and trip workspace (see AGENTS.md, "Azulejo"). Trip banner photo with the title on it; day tiles; selected stop and its pin share sun yellow; map and change box in one sticky side column.
- Fixed: map pins were numbered by every activity while the schedule numbers only sights, so pin 2 could be schedule stop 1. Pins now use the schedule's numbers; meals and breaks show as small dots. The duplicate stop list under the map is gone.
- Rome example removed from the planner and the empty-trip page (guests get "Browse trip guides"). Tests reach the fixture through `/plan?sample=rome&from=…` and `/example`.
- Not yet restyled in depth: account pages, budget, hotels and flights tabs, guides list. They take the new colours from the tokens.
