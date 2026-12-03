# Part 1 — Homepage, navigation, and guest access

Completed 3 December 2026.

## What changed

The homepage now explains the planner, opens a blank trip directly, and offers a separate Rome sample. Its three day buttons display the real sample schedule. Estimates are calculated from the same activity and cost model used by the itinerary and budget pages.

Guest access replaces the invented sample profile. No name, email, or password is collected by the public frontend. The account routes explain that account sign-in is not available yet and provide **Continue as guest**. The header shows guest mode, workspace, saved trips, and the active itinerary when one is open.

The global frontend-preview banner has been removed. Sample itinerary labels and local-save explanations remain beside the relevant content. The guest workspace explains browser storage, confirms leaving when there is unsaved work, and keeps saved trips available on return. Valid saved trips linked to a previous sample-profile session are copied once into guest storage without restoring that identity.

## Verification

- **22 frontend checks passed:** seven guest/homepage browser journeys, ten existing itinerary journeys, and five model checks.
- The seven focused checks passed again after the mobile heading spacing correction.
- **24 existing backend-connected browser checks passed** against an isolated local PHP/MySQL test environment after synchronizing the shared frontend source. No backend changes were needed.
- TypeScript, formatting, whitespace checks, and the production build passed.
- Chrome checked the actual production build under `/ai-travel-itinerary-planner/`, including guest entry, the EUR 165 → 162 walkthrough, EUR 38 remaining, save/reload/reopen, and a 375px mobile layout. No JavaScript errors, failed requests, HTTP errors, or API calls were recorded.
- Layout checks include 320, 375, 768, and 1440px widths. Desktop and mobile screenshots were inspected, including guest access and the workspace.

The first publication run was cancelled after more than seven minutes of slow Ubuntu 26.04 package downloads, before browser tests began. The workflow now explicitly selects Ubuntu 24.04 and bounds the browser-install and job durations. GitHub documents the named runner images and the changing `ubuntu-latest` alias in its [runner-image reference](https://github.com/actions/runner-images/blob/main/README.md). The application and its test requirements were retained.

![Homepage](images/home.png)

## Scope and next part

This revision completes the focused Part 1 implementation. It does not claim that the later frontend parts have received their individual design review. The next part is trip creation: the destination, dates, budget, currency, interests, validation, and review-page continuity.

The public site still uses sample itinerary data and browser-local saves. Real accounts, AI generation, live maps, and server persistence belong to later integration work. The full-project repository and the frontend API/model boundary remain in place for that work.
