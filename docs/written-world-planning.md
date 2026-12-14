# Written planning and worldwide destinations

The later [real AI connection](real-ai-connection.md) implements configured AI building and compound text edits. Runtime activation still needs a private API key/credits. The source-preview and flight boundaries below remain applicable.

Current checkpoint: 14 December 2026. This supersedes the closed city/interest selectors, walking-preference question and legacy manual intake described in earlier notes.

## Delivered flow

Home is discovery. `/plan` is the single five-category Next/Back questionnaire: destination/dates; budget/written interests; written day style/earliest activity; written exclusions; review. Destination, currency, interests, day style and exclusions are written inputs. Dates and time retain native calendar/clock inputs. There is no walking-preference control, interest checklist, destination dropdown or manual activity editor. Legacy `/trips/new`, `/trips/review` and `/trips/preferences` links redirect to `/plan`.

Write `Spain Granada`, `Granada Spain`, or `Granada, Spain`; the resolver normalizes country order. A city, region and country can distinguish ambiguous names. The backend resolves settlement identity, coordinates, country and time zone; client-supplied coordinates are not trusted. Unsupported or ambiguous lookups preserve answers and ask for clarification. There is no application city allowlist; source coverage still determines whether a suitable plan can be built.

Build opens the schedule preview automatically. Days retain numbered stop tables, maps, Google Maps links and source links. Unknown cities use a city/country heading rather than an unrelated Rome photograph. Text proposals support the existing bounded edits, explicit Apply/discard/Undo and versioned private saves. Written interests/style survive account entry, refresh and save/reopen. Visitors have no persistent trip history.

## Working data path

1. CSRF/rate-limited `POST /api/destinations/resolve` calls authenticated private Python `/v1/destinations/resolve`.
2. The fixed [Open-Meteo geocoding endpoint](https://open-meteo.com/en/docs/geocoding-api), backed by GeoNames, returns canonical settlement metadata. Explicit country filters prevent country/region abbreviation ambiguity. PHP upserts the resolved destination with provenance; an additive `location_metadata` migration preserves existing records.
3. `POST /api/planning/discover` validates canonical trip details, then calls private `/v1/discover`. [Wikipedia GeoSearch](https://www.mediawiki.org/wiki/API:Geosearch) retrieves at most 60 nearby pages within 7 km. Only identifiable physical places with usable coordinates survive filtering. Source URLs and retrieval dates remain attached; article prose/images are not copied.
4. Written interests map to broad internal tags and source-text matches; unsupported niches fail with a coverage explanation. Written exclusions filter candidates before scheduling. Accessibility and subjective tourist-trap constraints require clarification because these sources cannot certify them.
5. Coordinate clustering keeps nearby sub-sites in one daily zone. Each day has at most two or three main visits, downtime, buffers and the requested earliest start. Unsupported extra days stay open rather than repeating nearby compound attractions across days. Durations and initial walking times are estimates. PHP validates the returned plan before the existing account/ownership/versioned-save boundary.

`Use Rome example` is explicitly separate: it uses the bundled 61-place catalog and illustrative example. Ordinary Build uses source discovery; provider failure never silently becomes a successful example. Home's seven photographed cities are inspiration, not the destination limit.

## Boundaries to present honestly

This is a source-backed deterministic preview, **not connected LLM itinerary generation or a trained recommendation model**. Free writing is accepted, but arbitrary semantic instructions are not comprehensively interpreted without the optional AI connection. Day-style text is retained; a small interpreter selects the two/three-visit cap, and the explicit earliest-time input controls scheduling. Never claim every preference is fully understood.

Wikipedia coverage favors documented landmarks. It is not a complete current restaurant/cafe directory, accessibility source or reservation system. Opening hours and admission prices are unknown, not invented. A source retrieval date does not certify venue opening. Route checks remain an explicit subsequent action; the required checked-routes-before-LLM pipeline remains unfinished. Zero-budget plans cannot include places with unknown admission as if they were confirmed free.

Written currency codes support 156 recognized codes with zero or two minor-unit digits. `database/currencies.json` and `database/country-names.json` were generated from the installed Node Intl/ICU reference data, without adding a runtime dependency. Countries/territories/region aliases are reference names, not selectable destinations. Currencies requiring three/four fractional digits remain excluded because persisted costs use DECIMAL(10,2). No exchange-rate conversion is connected.

The optional OpenAI text interpreter and Duffel production flight quotes remain unconfigured; no paid calls were made in this block. External flight search remains available for arbitrary destinations. A configured flight provider also accepts a written arrival airport code for cities outside the original examples. No booking/payment/ticket issuance exists.

## Short demonstration

1. Start planning. Write `Spain Granada`, choose 12–14 April 2027, then Next. Confirm Granada, Spain.
2. Enter `400`, `EUR`, and `Moorish architecture, history, palaces and local streets`.
3. Write `Relaxed days with two main sights and time for photos`; enter `10:00` as earliest activity.
4. Write `shopping malls` in things to leave out; review and Build.
5. The itinerary opens automatically. Inspect source links, day groups, schedule and map. Treat hours, prices and unverified travel estimates as unknown.
6. Ask `In day 1 remove stop 1`, inspect the proposal, Apply and optionally Undo. Sign in to Save, then reopen from My trips.
7. For an offline presentation use the explicitly labeled Rome example. External lookup failure preserves the last usable plan and inputs.

## Verification and continuation

Final local verification: the complete 99-case browser/model suite passed, followed by the new worldwide-arrival-airport case (one additional pass). All 164 Python cases, Ruff, PHP syntax, Prettier, TypeScript and production build passed. A real public-source `Spain Granada` lookup and discovery returned HTTP 200 through the running app; browser review confirmed automatic schedule/map preview. GitHub CI runs all 100 browser/model cases together. Tests mock external source reads, exercise real PHP/Python/SQL boundaries for ordinary example flows, and cover worldwide account save/reopen with captured source fixtures. Python tests cover geocoding, ambiguity, source failures, physical-place filtering, niches, exclusions, clustering, schedule caps and currency precision. Actual bounded public Granada lookup/discovery is checked separately; tests do not call paid APIs.

Next: connect the already implemented live-provider adapters only after provider access/spending is configured; finish route-before-LLM orchestration, source freshness/hours validation and grounded explanations. Keep F2/F3/F4/F5 pending where incomplete. Training needs a defined dataset, baseline and held-out evaluation. Do not rebuild the questionnaire, accounts or persistence again.
