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

13 December 2026 - unified planning and Python service foundation implemented.

- **Completed:** F1's primary one-page flow on Home and direct planning entry; fixed traveler filler removed; four additional preference answers preserved through account entry and authenticated refresh; old outline review is optional. Destination cards select a city and lead to that same form. The primary build uses real React -> PHP -> private Python -> PHP validation -> editable result. Account save/reopen remains transactional and owner-scoped.
- **Python foundation:** isolated pinned environment, cross-platform setup/start/check scripts, strict Pydantic request models, private loopback service authentication, CSRF/rate-limited PHP bridge, source-based candidate filtering and compact neighborhood ordering, realistic scheduling with downtime and explicit unknown costs. Live/training status remains false.
- **Verification:** Python behavior/contract tests and browser regression coverage now include real service requests, invalid inputs, failure recovery, mobile/desktop accessibility, sign-in continuity and Python-built trip persistence. Local results: the complete 88-case browser/model suite passed; the 11 directly affected UI cases passed again after the final Home layout change; all 27 Python tests, Python lint/format, PHP syntax, TypeScript, Prettier and production build passed. GitHub CI is verified separately after publication.
- **Pending:** F2 live place/hours retrieval and route checking before LLM assembly; F3 richer grounded explanations; F4 scoped AI edits; F5 feedback dataset/model training; final F6 live-generation demonstration. The current backend output is a catalog preview, not live AI.
- **Next implementation task:** establish provider access/spending settings and the applicable storage/attribution/map requirements, then implement live place and route adapters before the structured LLM assembly/validation step. Keep the working preview available as an explicitly labeled mode.
- **Open dependencies:** no OpenAI or Google Maps keys were configured when checked; no training requirement or training dataset has been confirmed. The asynchronous questions about these remain unanswered. Never ask the user to paste secrets into chat.
- **Resume:** read this checkpoint and [the service guide](python-planning-service.md); inspect the current Git commit/status; continue the live provider block without rebuilding the unified form, accounts or Python service.
- **Run:** `npm ci`, `npm run setup:ai` (once per environment), then `npm run dev`. Verification commands: `npm run check:ai`, `npm run test:ai`, `npm run check:php`, `npm run typecheck`, `npm run format:check`, `npm test`, `npm run build`.
