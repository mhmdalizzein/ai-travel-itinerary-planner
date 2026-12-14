# Real AI building and text changes

Historical OpenAI implementation/activation checkpoint. The owner has since required free AI: [current free Gemini setup](free-ai-options.md) supersedes the paid key/billing commands below. The shared generation/edit/job contracts remain applicable.

Implemented connection checkpoint: 14 December 2026. Runtime activation and a real account smoke test are still pending an API key/credits. Passing controlled-provider tests is not proof of a live account connection.

## What the owner needs to do

OpenAI API billing is separate from ChatGPT. Create a project API key at [API keys](https://platform.openai.com/api-keys) and check available credits in [API billing](https://platform.openai.com/settings/organization/billing/overview). Eligible subscriptions may have promotional API credits; verify the API organization's actual balance. Never paste a key into chat.

From `C:\Users\Admin\Documents\travel-planner`, run:

```sh
npm run setup:openai
npm run verify:openai
npm run dev
```

Setup asks whether to enable paid calls, asks for the model (default `gpt-6.2-sol`, the documented balanced model), then accepts the key through a hidden prompt. Setup itself makes no API calls. It saves `.env.ai.local`, excluded from Git, outside the public web root. The launcher passes provider keys only to Python; PHP and Vite do not receive them. Existing private flight settings are retained. Process environment values take precedence over this file. Restart the existing dev launcher after changing settings. Other computers need their own private settings; GitHub does not receive the key.

`verify:openai` asks for explicit confirmation of one small paid, token-limited request. It sends no trip/account data. Success writes only a model/time/success record in ignored private storage and proves that one configured model call worked at that time. It does not certify every itinerary or future quota. This command has not been run against a real account in this checkpoint.

Without credentials/flags the existing source discovery preview and guided text parser remain available and clearly labeled. Once enabled, normal Build uses the AI job path. The explicit Rome example remains an example. An AI failure never silently becomes a successful preview or changes the last trip.

## Working build pipeline

1. The five written categories are collected/reused. PHP resolves canonical destination/dates/budget, applies CSRF/rate limits and starts a session-owned private job.
2. Python retrieves fresh nearby source-listed physical places through the existing Wikipedia/GeoNames path. The first structured AI call understands written interests, day style and exclusions (including non-English wording), ranks actual candidate IDs, identifies explicit must-see IDs and resolves exclusion terms. Incompatible or unverifiable requests ask for clarification.
3. Backend code rejects invented/duplicate/conflicting IDs, applies exclusions and unknown-admission rules, clusters coordinates, caps each day at two/three main activities and enforces the explicit earliest start plus later starts interpreted from written day style. Must-see choices that cannot fit cause clarification; scarce-source days stay visibly open.
4. FOSSGIS OSRM's foot service checks directional walking legs before schedule assembly. Batches preserve each daily group's ordering, validate snapped coordinates and discard cross-day legs. A process-wide limiter respects the provider's one-request-per-second ceiling. Unavailable/long/mismatched routes stop assembly.
5. The schedule model receives only allowed assignments, source evidence, unknown hours/prices, durations and checked legs. Output uses strict structured data. Trips longer than seven days are assembled in chunks; entirely open chunks need no model call. Backend validation checks every date, exact allowed IDs/order, stop caps, downtime, earliest start, finish, transfer gaps and available source hours.
6. PHP revalidates the completed Plan and protected trip details before the browser displays it. The preview opens automatically with tables, maps, source links and brief AI suggestions. Saving stays explicit, private and versioned.

Model-written venue names, coordinates, prices, reservations and travel durations are not accepted. Real current opening hours/admission are not supplied by Wikipedia and remain unknown. This is working orchestration for the available sources, not completion of all F2 source coverage requirements or model training.

## Natural-language changes

When AI editing is configured, the interpreter understands a named day and up to four operations in one proposal: remove, add, replace, less walking, start time, day/trip title and spending target. For example: `On day 2 remove the museum and add a park instead`, or an equivalent Arabic request. New venues must be present in the retrieved candidate set. Unavailable venues, unknown-price optimization, unsupported transport/accessibility and broad multi-day requests ask for clarification.

Backend code applies the batch atomically to a copy, enforces original constraints and checks the affected day's walking/schedule. Other days remain unchanged. The browser shows before/after changes and the resolved target day; Apply/discard/Undo and explicit account Save remain authoritative. One checked edited day does not refresh provenance for all untouched days. Changing a spending target does not change real prices.

## Jobs, privacy and usage

The PHP session owns each opaque job ID; possession of a guessed ID does not grant access. Auth changes retire the old session's results. Python's loopback API also requires the private service token. The queue has two workers, eight active slots, bounded retained results and expiration. Request IDs deduplicate retries; a different payload cannot reuse an ID. Restarted/expired jobs fail clearly. The browser retains written answers and the last plan.

Progress and Cancel are available for builds and edits. Cancellation stops subsequent work; it cannot undo an already submitted provider request/charge. A five-minute deadline is checked between bounded HTTP calls; the browser has a six-minute overall bound. Queue/results are private in-memory data, not permanent chat history or training records. No automatic model retries or model substitutions occur. Account IDs, email, passwords and sessions are excluded from AI payloads; the user's trip text, dates/preferences and source/route evidence are sent to OpenAI.

A typical occupied short trip uses one preference-selection call plus one schedule call. Longer occupied chunks and each edit require additional calls. Output budgets, queue limits, endpoint rate limits and explicit enable flags bound individual requests; these are not an account-wide dollar cap. Set account controls appropriate to the project and monitor API usage. Automated tests disable paid integrations and use controlled transports/job responses.

## Implementation and checks

- `ai_service/ai.py`: bounded Responses API requests, strict schemas, refusal/incomplete/error handling, no secrets in errors.
- `ai_service/generation.py`: selection, grouping, checked foot legs, chunked assembly and canonical Plan conversion.
- `ai_service/change_requests.py`: atomic text-operation batches and affected-day travel checks.
- `ai_service/jobs.py`, `backend/src/ai_jobs.php`, `frontend/src/planner/ai-jobs.ts`: private jobs, session ownership, progress, duplicate protection, cancellation and recovery.
- `scripts/setup-openai.mjs` / `scripts/setup_openai.py`, `scripts/verify-openai.mjs`, `scripts/ai-env.mjs`: hidden local setup, explicit connection check and process isolation.

Tests cover source/AI/route ordering, hallucinated IDs, source/routing/credit failures, earliest-start violations, thirty-day date coverage, multilingual compound edits, unchanged days, private job authorization, cancellation, deduplication, PHP completed-result validation, saved AI plans, frontend progress/Apply/Undo, and provider credentials excluded from PHP/Vite. Local verification passed 185 Python tests, three configuration tests, all 100 existing browser/model cases and the five new AI browser cases. Mobile AI progress passed overflow and accessibility checks. An actual public Granada foot-route batch was matched successfully. GitHub CI passed all 105 browser/model cases, 185 Python cases and the production build. The Windows hidden-key prompt also passed an isolated terminal test with a fake key; no real project key or paid AI account call was made.

## Official references

[OpenAI quickstart and separate API billing](https://developers.openai.com/api/docs/quickstart), [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [current model selection](https://developers.openai.com/api/docs/models), [FOSSGIS routing usage/attribution](https://routing.openstreetmap.de/about.html), [OSRM API](https://project-osrm.org/docs/v5.24.0/api/).

Next exact action: the owner configures a private API key/credits and runs the explicit connection check. Then verify one real short build and one natural-language edit with agreed API spend, source links, route provenance, save/reopen and failure recovery. Do not call mocked tests a completed live smoke test. Fuller venue/hour/food coverage, F3 evaluation and F5 learning remain separate work.
