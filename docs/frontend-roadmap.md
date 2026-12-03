# Frontend delivery in focused parts

The repository is the home for the full AI Travel Itinerary Planner. The current work is frontend-only. Each part should be implemented, checked in the browser, documented, and published before starting the next part.

## Part 1 — Homepage, navigation, and guest access

Completed in the Part 1 revision:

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

Completed in the Part 2 revision:

- A grouped trip form and a clear details → review flow, using the existing city/date/budget/currency/interest contract.
- A live outline with destination, inclusive dates, budget, selected interests, and a rounded spending guide per day.
- A collapsible mobile outline, compact progress display, and layouts checked from 320px to 1440px.
- Catalog-based calendar limits, validation after leaving filled fields, whole-yen guidance, and valid zero budgets. Currency changes preserve the number and do not convert it.
- Individual review edit links that focus the relevant field and retain the other details.
- Confirmation before replacing a draft with the Rome example or replacing an open itinerary with unsaved changes. Clear/cancel behavior and notices were checked separately.
- Clear separation between a custom trip's checked outline and the available Rome sample; exploring that sample retains the custom outline.

Verification: all 33 standalone frontend checks passed, including eleven focused Part 2 checks. The existing local PHP/MySQL flow passed 25 browser checks, including a new test for review links with server routing. TypeScript, formatting, and the production build passed. See [the Part 2 report](part-2-report.md).

## Part 3 — Itinerary and daily plan

Refine the overview, day navigation, schedule, loading and failure states, and map presentation. Keep every activity, time, and place consistent between views.

## Part 4 — Editing and budget

Refine adding, replacing, moving, and removing activities, and make the effect on day/category/trip estimates clear. Preserve unknown prices and valid schedules.

## Part 5 — Saved trips and account pages

Refine saved-trip browsing, reopening, removal, empty states, and account-page design. Real authentication and server persistence require later backend integration; frontend-only behavior must remain clear.

## Part 6 — Whole-site review

Review visual consistency, accessibility, responsive behavior, copy, navigation, and the complete presentation journey. Verify links between the documented use cases, shared data model, and implemented behavior.

Parts 3–6 remain pending. Existing screens remain usable while they await their focused review.
