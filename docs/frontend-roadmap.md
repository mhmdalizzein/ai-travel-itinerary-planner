# Frontend delivery in focused parts

The repository is the home for the full AI Travel Itinerary Planner. The current work is frontend-only. Each part should be implemented, checked in the browser, documented, and published before starting the next part.

## Part 1 — Homepage, navigation, and guest access

Implemented in this revision:

- A clear homepage with a direct planning action and a separate Rome sample walkthrough.
- A day-by-day sample card using the actual itinerary fixture and shared cost calculations.
- A responsive header, active navigation, keyboard focus, skip link, and reduced-motion handling.
- Guest entry without a name, email, password, or invented traveler profile.
- A guest workspace and browser-local saved trips that can be reopened after leaving and returning.
- Removal of the global preview banner. Sample labels remain beside sample content.
- Clear account availability, local-save behavior, storage failures, and confirmation before clearing unsaved work.
- Preservation of valid saved copies from the previous sample-profile session.

Verification: seven focused guest/homepage browser journeys plus the existing ten itinerary journeys and five model checks. Screenshots cover desktop and mobile; layout checks include 320, 375, 768, and 1440px widths. TypeScript, formatting, and the static production build are checked separately.

## Part 2 — Trip creation

Refine the city, dates, budget, currency, and interest form. Check sensible defaults, helpful validation, keyboard use, mobile layout, and continuity with the review page. Keep the catalog and rules aligned with the project model.

## Part 3 — Itinerary and daily plan

Refine the overview, day navigation, schedule, loading and failure states, and map presentation. Keep every activity, time, and place consistent between views.

## Part 4 — Editing and budget

Refine adding, replacing, moving, and removing activities, and make the effect on day/category/trip estimates clear. Preserve unknown prices and valid schedules.

## Part 5 — Saved trips and account pages

Refine saved-trip browsing, reopening, removal, empty states, and account-page design. Real authentication and server persistence require later backend integration; frontend-only behavior must remain clear.

## Part 6 — Whole-site review

Review visual consistency, accessibility, responsive behavior, copy, navigation, and the complete presentation journey. Verify links between the documented use cases, shared data model, and implemented behavior.

These later parts are not claimed complete by the Part 1 revision. Existing screens remain usable while they await their focused review.
