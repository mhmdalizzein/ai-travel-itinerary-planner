# Frontend architecture

This release completes the browser frontend. The public deployment uses the tracked public mode flag in `frontend/.env.demo`; it makes no PHP or AI requests. The same source retains the existing live API transport for later integration.

## One shared plan

`TripInput` holds raw form values. Catalog validation creates `ReviewedTrip`, which supplies the review and `createEmptyPlan()`. A manual plan has one day per inclusive date; empty days are visibly unfinished and may be saved as drafts. The separately labeled Rome fixture uses the same `Plan`, `PlanDay`, `Activity` and `Cost` types and calculations.

| Product concept | Frontend contract | Future database relationship |
|---|---|---|
| City, timezone | Catalog destination ID and labels | `destinations` → `trips` |
| Dates, traveler, budget, currency | Reviewed trip details; one traveler, 1–30 days | `trips` |
| Interests | Known, unique interest IDs | `interests`, `trip_interests` |
| Daily itinerary | Dated ordered days | `itinerary_days` |
| Stop, time, incoming travel | Ordered activities, schedule validation | `activities` |
| Optional place and pin | Name, paired nullable coordinates, place reference | `places` |
| Activity, food, local travel | One cost row per applicable category | `activity_costs`, `cost_categories` |
| Known subtotal, amount left | Derived integer-cent calculations | Derived values, not a second balance |

Missing prices are `null`; free components are `0.00`. Budgets and costs stay decimal strings. Integer cents avoid binary floating-point drift; yen accepts whole units. Currency selection does not perform conversion. Every summary reads the same cost rows. The Rome regression is 165 → 162 / 38 left, categories 62 / 85 / 15.

Coordinates follow the original schema's paired-null and range rules. Changing a place or pin clears its previous place reference. Fixture IDs remain untrusted sample IDs. Imported browser plans are validated before use, including unique identities/categories, catalog references, dates, positions, times, coordinate pairs and amount precision.

## Editing and navigation

The open working plan is separate from saved copies. Applying an edit changes that working plan. Reordering preserves durations and uses known incoming travel times; impossible schedules are rejected. Removal asks for confirmation, the last existing stop cannot be removed, and Undo restores the preceding day snapshot. Empty manual days are an explicit draft state; future transactional server saves must enforce the original completeness rule.

Native dialogs provide focus containment, Escape and cancellation. Data routers support a shared blocker for unapplied activity, budget and rename forms, including browser Back. Trip details survive navigation without a blocker because the raw input is retained. Replacing the open plan, opening another saved version, clearing details and leaving guest mode have explicit confirmations when work would be lost.

A reviewed outline is bound to the itinerary created from it. Budget changes update that bound outline. Exploring the separate Rome example leaves unrelated custom details intact.

## Storage and version handling

| Key | Storage | Purpose |
|---|---|---|
| `itinerary.guest.session.v1` | Session | Active guest flag, no personal identity |
| `itinerary.guest.details.v1` | Session | Raw input, reviewed outline and optional bound plan ID |
| `itinerary.guest.open.v1` | Session | Open working itinerary |
| `itinerary.guest.trips.v1` | Local | Explicitly saved browser copies |

The guest is typed as `kind: 'guest'`, browser ID zero, with no email. Signing out clears session work; saved copies remain. Session work survives refresh in the same tab while its storage is available. Storage exceptions fall back to usable in-memory work and show truthful warnings. Unapplied fields and work that cannot be retained receive close/reload protection.

Saves re-read storage under a Web Lock where supported, compare `saved_at` with the open version and reject stale writes. The user may reopen the newer version or save a separate copy. Storage/focus events refresh the list without replacing open work. Removing a saved copy keeps the working itinerary open. This is browser conflict protection, separate from the future server `version_no` contract.

Backups are versioned JSON, limited to 5 MB and 100 trips. All records must validate before import. Existing copies are retained; identical plans are skipped and ID collisions become separate copies. Corrupt saved data is kept untouched until explicit repair, with an original-data download first. Repair retains readable records. No browser value proves server ownership.

## Map boundary

`DayMap` receives activities, selected activity ID and a selection callback. `MapCanvas` is loaded only after **Show map**, keeping Leaflet and tile requests out of the initial page. Numbered markers and the location list select the same schedule record. Unmapped stops remain listed. Tile failure and module failure retain the schedule and expose retry or fallback.

The frontend uses Leaflet 1.9.4 and OpenStreetMap tiles, visible attribution, normal browser caching and no prefetch/offline downloads. The line connects stops in order; it is not directions or a feasibility calculation. Automated tests intercept tiles. The original proposed Google Maps integration remains a later provider decision; replacing `MapCanvas` does not change the ERD, activity/place model or day-selection interface. No Google API key or alternate place database was introduced.

## Future service integration

The original PHP/MySQL account and trip-detail validation work remains in the full local project and is regression tested separately. It is not deployed to GitHub Pages. Online account transport, real OpenAI generation, verified places/routing and transactional cloud persistence are later backend missions.

Future endpoints must validate details again, derive ownership from the authenticated session, resolve external places to trusted records, preserve drafts on errors, validate generated schedules/costs, enforce complete saved days and protect updates with server versions. The frontend does not pretend those services exist.

## Account entry

Home, sign-in and registration retain an allowlisted local destination (`details`, `example`, `trips`, `account`, or `workspace`). Anonymous visitors choose sign-in, account creation or guest access before opening those tasks. Existing guests can open the account screens without discarding their working itinerary or raw trip details. `account-entry.ts` rejects external and unknown redirects. See [the account-entry correction](account-entry-fix.md).
