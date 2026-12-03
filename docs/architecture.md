# Frontend milestone and integration boundary

The repository represents the entire travel-planner project. Only its frontend milestone is published now.

## Data model

Trip details use destination IDs, strict calendar dates, an exact decimal-string budget, an ISO currency code from the supported list, and interest IDs. The current form accepts one traveler, one city, and 1–30 inclusive days. Currencies are EUR, USD, GBP, LBP, TRY, and JPY; yen uses whole amounts. No exchange-rate conversion is implied.

The Rome fixture is derived from the project's approved SQL/storyboard sample. Days contain ordered activities; each activity has its own incoming travel estimate and applicable cost components. Category codes are `activity`, `food`, and `local_travel`. A missing applicable estimate is `null`; a known free component is `"0.00"`. Day, category, and trip totals are derived from the same cost rows using integer cents.

This yields original day totals of EUR 55, 60, and 50. Replacing EUR 7 gelato with EUR 4 coffee changes Day 1 to EUR 52. Adding a free exterior visit and removing a free walk retain that amount. The edited trip total is EUR 162, with categories EUR 62 / 85 / 15. These values are test assertions, not independent hardcoded display totals.

Editing checks end-after-start, overlaps, and known incoming travel gaps. Reordering preserves durations and adjusts times using the sample travel values; it rejects a day that cannot fit or requires an unknown travel time. This is a local consistency check, not a claim of real-world route or opening-hour feasibility.

## Adapter boundary

`src/api.ts` sends requests through the browser-local demo adapter when `VITE_FRONTEND_DEMO=true`. Demo session/profile state is held in session storage; passwords are not retained. Browser-local saved trips are versioned and validated before loading. A storage write failure keeps the open plan and shows an error.

The demo emulates the existing account, catalog, and trip-details contracts so those pages do not need a separate visual design later. It is not authentication, a private account system, AI generation, or database persistence. The separate live branch of the API client will require the project's actual PHP endpoints and a same-origin HTTPS deployment in a future milestone.

Future itinerary generation must validate inputs on the server again, resolve real place IDs, label unknown external data, and preserve the input draft on failure. Future saving must derive ownership from the authenticated server session, enforce the complete-day rules, use a transaction, and protect edits from stale versions. Client demo IDs and browser storage are not proof of ownership.

## Preview-only states

- The trip review's **Presentation options** opens an intentional failed-generation/retry screen.
- With a sample itinerary open, the hash route `/itinerary/day/1?map=unavailable` shows the map fallback while retaining the schedule.
- Empty custom estimates stay unknown; zero stays free.
- Changing the budget can demonstrate an over-budget plan.
- Saved copies survive refresh in the same browser/profile; unsaved plans do not.

No backend files, SQL dumps, credentials, API keys, local runtime state, or personal accounts are included in the published milestone.
