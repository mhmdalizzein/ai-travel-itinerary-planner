# Frontend milestone and integration boundary

The repository represents the entire travel-planner project. Only its frontend milestone is published now.

## Data model

Trip details use destination IDs, strict calendar dates, an exact decimal-string budget, an ISO currency code from the supported list, and interest IDs. The current form accepts one traveler, one city, and 1–30 inclusive days. Currencies are EUR, USD, GBP, LBP, TRY, and JPY; yen uses whole amounts. No exchange-rate conversion is implied.

The Rome fixture is derived from the project's approved SQL/storyboard sample. Days contain ordered activities; each activity has its own incoming travel estimate and applicable cost components. Category codes are `activity`, `food`, and `local_travel`. A missing applicable estimate is `null`; a known free component is `"0.00"`. Day, category, and trip totals are derived from the same cost rows using integer cents.

This yields original day totals of EUR 55, 60, and 50. Replacing EUR 7 gelato with EUR 4 coffee changes Day 1 to EUR 52. Adding a free exterior visit and removing a free walk retain that amount. The edited trip total is EUR 162, with categories EUR 62 / 85 / 15. These values are test assertions, not independent hardcoded display totals.

Editing checks end-after-start, overlaps, and known incoming travel gaps. Reordering preserves durations and adjusts times using the sample travel values; it rejects a day that cannot fit or requires an unknown travel time. This is a local consistency check, not a claim of real-world route or opening-hour feasibility.

## Trip creation and review

The trip form reads catalog records and holds the existing `TripInput` in the shared, identity-scoped draft provider. The live outline derives its content from that same input and catalog. A successful validation action produces the `ReviewedTrip` rendered by the review page; no separate review values are invented and no partial trip is saved.

`trip-budget.ts` derives the display budget and approximate daily allowance from the decimal-string amount using integer cents. Yen guides round to whole yen. The allowance is explicitly a rounded spending guide, not an activity-cost estimate or a set of daily amounts to persist. The input amount is never overwritten by rounding or currency changes. Actual itinerary costs continue to use activity cost rows in the planner model.

The calendar picker derives its end-date range from the chosen start and catalog duration limit, clamped to the supported database year range. The existing shared validation still checks actual calendar dates and inclusive duration; it permits past dates and does not silently repair a traveler's selections.

Review edit links use an allowlisted `edit` query value to focus the appropriate field after the catalog loads. They preserve the rest of the raw draft. Error-summary links focus their fields without changing the route, in both hash and server routing.

Using the Rome prefill asks before replacing existing trip input. Clear-details confirmation keeps cancel and success notices distinct. Opening another sample from review also asks before replacing an open itinerary with unsaved changes. Valid non-Rome outlines remain available when the separate Rome sample is explored.

## Adapter boundary

`src/api.ts` sends requests through the browser-local adapter when `VITE_FRONTEND_DEMO=true`. Guest entry uses a separate `/auth/guest` adapter action with no credentials. Only an `active` flag is held in session storage (`itinerary.guest.session.v1`); a memory fallback allows exploration when storage is blocked. The guest is explicitly typed as `kind: 'guest'` with browser-only ID zero and no email. Real account transport remains separate.

Saved guest trips use `itinerary.guest.trips.v1` in local storage. Records are validated before loading; a failed write preserves the open plan and shows an error. Leaving guest mode destroys unsaved state while retaining saved copies. Re-entry, including through the homepage's **My trips** link, reopens the same browser guest space. The former sample profile is never restored. On explicit entry, valid saved trips associated with its session marker are copied once into guest storage; the legacy marker is removed after a successful copy. A failed copy retains the marker for a later attempt.

The guest-entry route waits for the identity-scoped draft provider to mount before filling sample details. This prevents an entry transition from losing the chosen example. The homepage reads the same Rome day fixture and `estimate()` calculation as the itinerary; it does not maintain separate prices or schedules.

The adapter retains the catalog and trip-details contracts for later integration. It is not authentication, a private account system, AI generation, or database persistence. The public account routes explain availability and offer guest access instead of accepting fake credentials. The separate live branch of the API client will require the project's actual PHP endpoints and a same-origin HTTPS deployment in a future milestone.

Future itinerary generation must validate inputs on the server again, resolve real place IDs, label unknown external data, and preserve the input draft on failure. Future saving must derive ownership from the authenticated server session, enforce the complete-day rules, use a transaction, and protect edits from stale versions. Client demo IDs and browser storage are not proof of ownership.

## Preview-only states

- The trip review's **Presentation options** opens an intentional failed-generation/retry screen.
- With a sample itinerary open, the hash route `/itinerary/day/1?map=unavailable` shows the map fallback while retaining the schedule.
- Empty custom estimates stay unknown; zero stays free.
- Changing the budget can demonstrate an over-budget plan.
- Saved copies survive refresh and leaving/re-entering guest mode in the same browser; unsaved plans do not.

No backend files, SQL dumps, credentials, API keys, local runtime state, or personal accounts are included in the published milestone.
