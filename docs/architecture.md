# Application architecture

React Router provides public Home, Help and planning routes, account entry, and protected history and account routes. Visitors can inspect and edit an example or create an itinerary; only saving and private history require sign-in. Visitor work stays in memory and is carried into the account on sign-in, while authenticated refreshes restore account-scoped drafts. Navigation exposes Home, Plan a trip and Help. Signed-out visitors see Sign in, with registration available inside it. Signed-in users see My trips and Account. An open itinerary adds Current trip. Legacy workspace URLs redirect to My trips.

## Accounts and data ownership

PHP creates and verifies password hashes, rotates authenticated sessions, and checks CSRF tokens and request origins. Every history, save, open and delete query is scoped to the user ID from the server session. Client IDs and JSON owner fields cannot grant access to another account. Guests cannot retrieve trip history.

The MySQL schema keeps the existing users, destinations, interests, trips, trip_interests, itinerary_days, places, activities, activity_costs and cost_categories tables. Trips and activities carry stable client keys; trips retain source and server version metadata. A save validates dates, amounts, catalog references, activity order, travel gaps, costs and locations, then writes the complete trip in one transaction. Any failure rolls back. Updates and deletion compare saved versions to prevent stale changes.

## Frontend state

The API client uses same-origin HTTP-only session cookies and server CSRF tokens. The planner loads history from the API. Temporary working plans and outlines are scoped to the current account in session storage and cleared on explicit sign-out. They are separate from saved database records. Storage failures preserve in-memory editing and show a save-before-refresh message.

Homepage city and date selections travel through allowlisted router state across account entry. Applying them to existing details asks for confirmation. New trips contain one empty day per inclusive date and can be saved as drafts. All summaries derive costs from the same activity cost rows using integer cents.

## Interface and maps

Saved-trip cards use padded grid columns for details, estimates and actions, with stacked layouts on phones. Forms, dialogs, tables, panels and headings constrain their own content and reflow at narrow widths. Layout tests include long trip titles and phone, tablet and desktop widths.

Leaflet loads only after Show map. OpenStreetMap tiles include attribution. Stops without coordinates remain in the schedule. The connecting line shows order, not routing directions. No map failure prevents itinerary editing.

## Verification and delivery

All regression files remain in the active suite. Coverage includes real registration and login, sign-out, account isolation, CSRF, optimistic save versions, rollback after invalid input, schedule editing, estimates, search handoff, keyboard access, dialog behavior and responsive layouts. CI provisions MySQL and runs PHP, TypeScript, formatting, browser and build checks. Deployment requires a PHP/MySQL service alongside the frontend; it is not a static-only application.
