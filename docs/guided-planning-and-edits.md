# Guided planning, automatic preview and edit proposals

Historical 13 December checkpoint. [Written worldwide planning](written-world-planning.md) supersedes the closed question controls and legacy intake routes. The 14 December [text-only edits and flights update](text-edits-and-flights.md) supersedes the manual editor, four-operation limit and Advanced tools described below.

Implemented on 13 December 2026. This supersedes the long-form primary planning layout. Home remains discovery, `/plan` is the canonical guided questionnaire, and the preserved all-fields/manual outline lives under Advanced tools.

## Demonstrate

1. Choose Start planning or a destination from Home.
2. Complete five categories using Next and Back: destination/dates; budget/interests; daily pace/start/walking; exclusions; review. Each category validates only the answers needed at that step. Known values carry through navigation and account entry. The Rome example explicitly fills a complete editable answer set.
3. Choose Build itinerary. The PHP/Python catalog-preview backend creates the plan, then the browser opens `/itinerary#trip-preview` and focuses the preview. It shows day selectors and a schedule table with times, places, numbered stops, transfers and known/unknown estimates. Mobile uses readable table rows as stop cards. Open the matching map or Google Maps directions from the preview.
4. Select a day and Ask for a change. Try `Start this day at 10:30`, `Remove stop 1`, `Rename this day to History and coffee`, or `Set trip budget to 250`.
5. Read the Before/After proposal. The current itinerary stays unchanged until Apply changes. Keep original discards it. Applying returns to the updated preview; Undo is allowed only if later work has not changed the plan. For a signed-in traveller the trip then saves itself (the header shows Saving… then Saved).

## What the editor does now

The default **Guided edit mode** is a deliberately limited parser, not an AI model. It supports the exact example request patterns above, case-insensitively. Unsupported/ambiguous requests ask for clarification and leave the plan unchanged. The UI states this limitation. Replacing venues, budget optimization, broad replanning and fresh source-backed substitutions remain pending. Changing the budget target does not change admission/meal prices or prove affordability.

The chat is scoped to the selected day, except an explicit trip-budget change. Editing another day requires selecting it. The service never writes to MySQL. Other days, source records, stop IDs and visit durations stay unchanged for a time shift. Removing a stop invalidates affected transfer estimates; route status is reset. A catalog-preview rest period cannot be removed through this editor. Later starts are checked against the trip’s earliest-start preference and an 18:30 finish.

Visitor transcripts stay in component memory. They are not added to saved plans or used as training data. Inputs/current plans are preserved on failure. Switching days cancels the outstanding proposal request; applying a proposal checks the original plan reference, so a later manual edit is protected. Signing in/out continues to use the existing account-scoped working state.

## Request and validation boundary

Browser -> CSRF/rate-limited PHP `POST /api/planning/edit` -> existing complete-plan validation and canonical destination/details -> authenticated loopback Python `POST /v1/edit` -> typed request/intent validation and bounded operation -> PHP validates the proposed plan and unchanged days -> browser structural validation -> explicit Apply -> existing explicit account save.

`GET /api/planning/edit-status` reports `guided` or `ai` and supported actions; it exposes no credentials. Python independently checks dates, activity IDs/order, schedule gaps, coordinates, prices and request size. The public bridge caps payloads/responses. No submitted owner ID or arbitrary provider URL is accepted. Existing trip ownership, expected-version saves and account boundaries remain authoritative.

## Optional real AI interpretation

The server-side OpenAI Responses adapter can interpret natural wording into the **same four bounded operations**. It uses strict JSON Schema, existing selected-day IDs only, a short timeout, no automatic retries, no redirects, `store: false`, and bounded output. Refusals, incomplete output, invented IDs and invalid schedules cannot be applied. The backend executes the operation; a model cannot write arbitrary plan fields or invent a venue. Real-provider access has not been configured or smoke-tested here; HTTP contract tests use controlled responses.

To enable later, configure these in the environment of the development/service process before launching it:

```text
AI_EDITS_ENABLED=1
OPENAI_API_KEY=<server-only credential>
AI_EDIT_MODEL=<explicit supported structured-output model>
```

Do not put credentials in Vite variables, frontend code, Git, screenshots or chat. This is separate from the PHP database `.env`; the Python process must receive the server environment. The explicit flag prevents unexpected paid calls merely because another tool has a key configured. Confirm provider access/spending before enabling or performing a live test. This does not enable live itinerary generation, new-place retrieval or model training.

## Verification and continuation

Python tests cover unchanged days, preserved original input, invalid IDs/times, rest preservation, zero/no-op changes, yen fractions, unsupported scope, private endpoint authentication, credential handling, model failures and bounded AI output. Browser tests cover category validation, Back, automatic focus/preview, proposal/apply/undo, stale proposals, failure recovery, versioned private saving, CSRF, responsive tables and accessibility.

Continue with [the live-provider activation checklist](live-provider-boundary.md) and [the accepted backlog](next-functions.md). F4 is partially implemented for these four operations; it is not complete for cheaper/less-walking/replacement requests. The owner did not understand API setup and asked what was needed; we explained that no action is required from them during this frontend block. Do not repeatedly ask for secrets or imply ChatGPT sign-in connects the website’s AI runtime.
