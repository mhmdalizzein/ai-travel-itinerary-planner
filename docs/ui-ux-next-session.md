# UI/UX delivery checkpoint

The primary form/result flow was subsequently updated to guided categories, automatic table preview and edit proposals. Read [the current guided-planning guide](guided-planning-and-edits.md) first. The record below describes the preceding usability checkpoint.

Implemented on 13 December 2026 after the owner resumed the saved review. The work addresses clarity and readability; it does not enable live AI generation or training.

## Delivered behavior

- **One planning entry:** Home is for destination discovery, the example and an explanation of the journey. Start planning, destination cards and the navigation lead to `/plan`. It preserves entered details instead of resetting them. City choices are applied after session restoration, so an early click by a returning user is not lost. Old Home planner bookmarks redirect to the same form.
- **Readable interface:** Arial/Helvetica, a 17px base, readable form hints/navigation, larger schedule titles and map numbers, comfortable controls and consistent responsive spacing. Existing olive/cream styling and destination photographs are retained. Small legacy font-size declarations were corrected across the existing stylesheets; `usability.css` coordinates the shared hierarchy and responsive workspaces.
- **Clear result:** prominent city/country/dates and concise save status, a next-step panel, View day 1, readable daily cards with explicit route actions, and planning/source details after the daily results. Unknown costs are labeled Prices to confirm rather than presented as free.
- **Daily workspace:** a compact header prioritizes the actual day. Desktop shows the schedule and map together; mobile/tablet offers Schedule / Map & directions controls. Selecting a map stop returns mobile users to that numbered schedule item. Map failures preserve schedule and external directions; failure messages occupy their own space instead of covering controls below them.
- **Google Maps navigation:** safe encoded search and WALK direction URLs for places, consecutive pinned legs and the ordered day route. Long days split with at most three intermediate waypoints and overlap the boundary stop, preserving every pinned leg. Missing coordinates are explained and omitted from directions. The embedded map remains Leaflet/OpenStreetMap; its line shows stop order. No Google map/API integration or checked Google travel time is falsely claimed.
- **Practical Help:** six searchable guides with numbered steps, contextual actions, visible unknown-data explanations and a no-results recovery. Search results appear directly beneath search; compact topic links are shown when no query is active.
- **Manual planning and accounts:** the optional outline/empty-day flow is available under Prefer to arrange your own days. Existing visitor exploration, account entry, save/reopen, ownership checks, edit recovery and stale-save protection remain in place.

## Verification and demonstration

The Playwright suite retains all previous coverage, updated for the intentional entry-flow changes, and adds route-order/waypoint checks, early-session city selection, mobile schedule/map switching, failed-map recovery, Help search, old-bookmark compatibility and readable primary text. Automated accessibility and fitted-panel checks cover mobile and desktop. TypeScript, formatting and production build are checked; the delivery reports the final browser/CI result.

Demo: Home -> choose Rome -> set dates/budget/interests and travel style -> Build itinerary -> View day 1 -> Schedule / Map & directions -> Google Maps walking route -> edit a stop -> budget -> sign in (the trip saves itself) -> My trips -> Open trip. Help explains each of these actions. Current source coverage remains the labeled catalog preview, with unknown prices/hours and explicitly estimated travel times.

## Next work

Continue the accepted backend pipeline in [the backlog](next-functions.md) and [the live-provider checklist](live-provider-boundary.md). Provider access, source-specific map/retention/attribution decisions, live orchestration and real-provider end-to-end verification remain pending. Whether assessment requires training our own model still needs clarification. Do not rebuild the unified form or claim this UI work completes live AI.

Active checkout: `C:\Users\Admin\Documents\travel-planner`. Run `npm run dev` and open the printed frontend URL, normally http://127.0.0.1:5180/. Review current Git status/checkpoint before continuing. API credentials must remain server-side and must not be pasted into chat or committed.
