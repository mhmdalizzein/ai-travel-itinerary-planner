# Part 2 — Trip creation and review

Completed 3 December 2026. This is the second focused frontend part, covering the form and review for UC03: enter trip details.

## Delivered

The trip form groups destination/dates, budget/currency, and interests into one readable page. A live outline uses the same draft and catalog, so the selected city, inclusive duration, amount, and interests stay consistent. On mobile it collapses above the form; the compact progress display keeps the first destination field visible in the checked 375 × 812 layout.

Budgets have currency-specific guidance. Yen requires a whole amount, zero remains valid, and changing currency retains the entered number without conversion. The displayed daily allowance is an approximate spending guide rounded from integer cents. It never replaces the original budget or the itinerary's estimated activity costs. For example, EUR 200 over three days displays about EUR 66.67 per day; EUR 180.50 displays about EUR 60.17.

The calendar picker follows the catalog's inclusive 30-day limit, while the existing validation continues to reject invalid/reversed/overlong dates. It does not silently change dates or introduce a new restriction on past travel dates.

The review displays the validated outline and provides specific Edit links for destination, dates, budget, and interests. Each returns to and focuses the correct field, retaining the other inputs. The shared form, review, and API contract remain aligned.

Replacing an entered draft with the Rome example requires confirmation. Clearing details distinguishes cancellation from successful clearing, with keyboard focus restored appropriately. Opening a sample also asks before replacing an open itinerary with unsaved changes. Exploring the separate Rome sample keeps a custom city's outline available for return.

![Trip form and live outline](images/trip-details-desktop.png)

![Trip review](images/trip-review-desktop.png)

## Verification

- **33 standalone frontend checks passed:** the previous 22 plus nine new browser journeys and two new calculation/calendar checks.
- **25 backend-connected browser checks passed** in the existing local full project using isolated PHP/MySQL, including a new check for review links, focus, and checked budget values with server routing. Backend source and schema were unchanged. These local integration tests are separate from this repository's frontend-only runner.
- TypeScript, formatting, whitespace checks, and the static production build passed.
- Desktop and mobile screenshots were inspected. Responsive and keyboard checks include 320, 375, 768, and 1440px widths.
- The actual production bundle was checked under the GitHub Pages folder path: guest entry; outline/review agreement; focused edits; reversed-date and fractional-yen rejection; EUR 165 → 162 itinerary editing; EUR 38 remaining; save/reload/reopen; and preservation of a separate Paris draft. No JavaScript errors, HTTP errors, or API calls were recorded.

The eleven focused checks cover live-summary accuracy, raw decimal preservation, all four edit links, currency changes, whole-yen rounding, zero budgets, leap-year and 30-day boundaries, keyboard error links, prefill/clear confirmation, custom-outline continuity, open-plan protection, mobile layout, and calculation edge cases.

Review found two presentation issues before publication: the initial mobile layout put the first field too far down, and an initial clear-cancellation handler displayed the success notice. Both were corrected and covered by the focused checks. Older local browser assertions also needed to target the review region explicitly because the form now repeats city and budget text in its live outline; their expected amounts and destination checks were retained.

## Connection and stopping point

Destination/interest IDs, exact budget strings, currency codes, inclusive dates, and one-traveler scope retain their existing meanings. The frontend uses the same catalog, validation helpers, draft provider, and API boundary as before. No new database columns, duplicate pricing model, currency conversion, account identity, or AI service was introduced.

Part 2 ends with a checked, editable trip outline and a consistent handoff to the existing sample itinerary. **Part 3 — itinerary and daily plan — is next.** The later frontend parts and real backend integrations remain separate work.
