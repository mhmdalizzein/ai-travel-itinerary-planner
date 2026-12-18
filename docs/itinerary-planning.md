# Suggested itinerary design

For the required target behavior, read [the confirmed itinerary requirements](itinerary-requirements.md). The descriptions below document the current implementation and earlier demo; they do not override that target.

## Demonstrate the new flow

1. Start with `npm run dev` and open the printed URL, normally http://127.0.0.1:5180.
2. Show destination photographs, region filters and Start planning. Home contains no duplicate planning form.
3. Choose a destination card or Start planning to open the single planning page. Choose three dates, then add a total budget and interests.
4. Use Next and Back through the question categories: budget/interests, daily pace/start/walking, exclusions, then the review table.
5. Choose **Build itinerary** to call the PHP/Python catalog-preview backend directly. The first-day table preview opens automatically. Show day selection, one neighborhood per day, source-linked places and a lunch/free-time break; ask for a change and review its proposal before applying.
6. Open **Places and sources**. Use **Check walking routes** to replace rough walking times with pedestrian-route estimates. The service is external and optional.
7. Open a day. On mobile/tablet choose Schedule or Map & directions; on desktop the schedule and map appear together. Open the pinned-stop walking route or an individual place in Google Maps, then edit a stop and review costs. Unknown admission and meal prices remain visibly unknown. Check current hours directly with the venue.
8. Sign in to save. Open My trips and reopen the itinerary; its preferences and route status remain attached to the saved trip.

## What runs today

The UI uses React, TypeScript, React Router and plain CSS. PHP serves the public catalog and account API; MySQL stores private trips. A private Python/FastAPI service now performs catalog-preview scheduling through the PHP boundary. See [the current service guide](python-planning-service.md). No new UI framework, remote font or image-generation service is required.

`database/curated-places.json` is the canonical shared catalog. It contains 61 places in Rome, Paris, London, Tokyo, Istanbul, Beirut and New York. Each record has a Wikidata ID, name, coordinates, neighborhood, source URL and source-check date. Durations and avoidance tags are editorial. Opening hours are explicitly null rather than fabricated.

The browser requests the selected city's catalog from `GET /api/places?destination_id=6`. The bundled copy keeps planning usable if that request fails. Incoming catalog payloads are validated before use. No paid API key is needed for the catalog preview or Google Maps URL links. Google Maps API data and embedded Google maps are not enabled.

The scheduler filters excluded places, ranks neighborhoods by interests, chooses at most two or three main stops in each neighborhood, and orders them by proximity. It caps pairwise distance for shorter-walk preferences, starts no earlier than requested, includes a break and buffers, and stops by 18:30. A zero budget selects free public areas. Extra days and unavailable matches stay open rather than receiving invented filler.

Initial travel times use a distance-based approximation and are labeled estimated. A user-triggered route check calls the pedestrian network at `routing.openstreetmap.de/routed-foot`, sequentially and below one request per second. All checked days are applied atomically. Invalid responses, timeouts and days that become too long leave the original plan intact. No live traffic, transit availability, accessibility guarantee or precise arrival-time guarantee is implied.

Saving validates preferences and the itinerary on the PHP server, then writes the trip transactionally with owner and version checks. `planning_preferences` stores the five answers and planning method/status. The local startup helper adds the nullable column to existing databases without removing data; other installations use `php backend/bin/migrate.php`.

## Adding an LLM later

No model is connected or represented as active today. Tested provider adapters and validation contracts exist separately; see [the live-provider boundary](live-provider-boundary.md). Provider credentials belong in server environment variables, never frontend code or Git. The next integration should retain the current source and schedule checks:

1. Fetch candidate records from the curated catalog or a configured Places provider. Preserve provider ID, coordinates, source, opening-hour timezone and fetched timestamp. Treat missing hours and prices as unknown.
2. Filter the five user answers and negative constraints. Cluster candidates by neighborhood/proximity and allocate days; do not ask the model to invent new attractions.
3. Verify route legs with a configured pedestrian/transit routing provider before asking the model to assemble the final schedule.
4. Pass only the permitted place IDs, durations, verified route legs, available hours and user constraints to the model. Require structured output referring to those IDs, with at most two or three main activities, buffers, downtime and the requested earliest start.
5. Reject unknown IDs, conflicting hours, excessive daily activity counts, negative-constraint violations, impossible transfers and overlapping times. Preserve the last usable plan on provider/model failure. Display when source information was checked.

The model can write a day summary and explain the chosen route. Place identity, prices, availability, opening hours and route durations must come from supplied records or remain unknown. Public source text is data, not instructions for the model.

## Sources and inspiration

The design review considered [Mindtrip](https://mindtrip.ai/), [Wanderlog](https://wanderlog.com/), [Layla](https://layla.ai/), [Trip.com](https://www.trip.com/) and [Skyscanner](https://www.skyscanner.net/). The implementation uses destination photography, prominent trip search, guided preferences and editable daily plans. The 18 December redesign replaced the earlier olive palette with the teal and terracotta system described in next-functions.md.

Routing terms: [FOSSGIS service information](https://routing.openstreetmap.de/about.html). Map attribution: [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Image sources and individual licenses: `frontend/src/data/photo-credits.json`; the photographer and license of each CC BY / BY-SA photo appear as its hover text (the visible credits page was removed at the owner's request, 18 December).
