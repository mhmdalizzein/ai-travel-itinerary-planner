# Live-provider boundary: implementation and activation checklist

Implemented and fixture-tested on 13 December 2026. These modules are not called by the public application yet. The running product remains the explicitly labeled catalog preview. No live provider requests, paid calls or model training were performed for this checkpoint.

## Implemented modules

- `ai_service/providers.py`: Google Places Text Search, Google Routes WALK and OpenAI Responses HTTP adapters. Clients receive credentials explicitly; there are no browser keys or hidden background requests. Endpoints are fixed HTTPS destinations, redirects disabled, requests timed out, responses size-checked and failures sanitized. The adapters do not retry billable requests automatically.
- `ai_service/live_contract.py`: typed, transient place evidence, ordered daily assignments, directional walking legs, structured AI output and separate backend business validation. Provider content is not written to the database, cached, embedded or used as training data by these modules.
- `ai_service/tests/test_live_contract.py`: controlled HTTP responses using `httpx.MockTransport`, including success, invalid source records, malformed hours, refusals, incomplete output, invented IDs, redirects, timeouts and rate limits. These prove local contracts, not actual account access or real-world coverage.

## Data and validation rules

Places retain source IDs, coordinates, a check timestamp, source link, attribution and available regular opening windows. Invalid/foreign/closed/duplicate records are removed. Country filtering is implemented; precise destination-area boundaries still belong in the live selection step. Missing admission prices are unknown, never assumed free. Visit durations are editorial estimates. Regular weekly hours do not prove future holiday hours; absent hours stay unknown and explicit closed dates cannot be scheduled.

Before an LLM request, validation checks exact trip-date coverage, unique allowed IDs, source/route freshness (currently at most 24 hours), exclusions, daily main-stop caps, pairwise coordinate compactness and a checked directional walking leg between consecutive main stops. Requested constraints with unverified source coverage fail instead of being reported satisfied. Zero-budget assignments require explicitly confirmed free admission.

OpenAI receives only the request and validated evidence, with strict JSON Schema output, `store: false`, an explicit configured model and a bounded output budget. Assembly is limited to seven days until chunked generation exists. There are no implicit fallback models or automatic retries.

The result must preserve every assigned date, main-place ID and order, contain a rest period and fit earliest start/18:30 finish, venue windows, visit durations, 15-minute buffers and the supplied walking legs. Breaks are unlocated 60-minute blocks, not invented restaurants. Names, prices, visit lengths and routes are resolved from backend evidence rather than accepted from model output. Free-form explanations still need grounded rendering/review; schema validation alone cannot prove every narrative assertion true.

## Required next work, in order

1. Confirm available server-side provider access, permitted API spending and whether assessment requires training our own model. Do not paste or commit secrets. No key was configured when checked for this checkpoint.
2. Review the actual provider account terms, attribution, retention and map requirements before choosing the live display/save design. The existing Leaflet/OpenStreetMap preview map must not simply receive Google Places content without resolving those requirements. Keep source-specific content out of training data unless explicitly permitted.
3. Implement the live orchestrator: bounded searches, destination-area checks, interest/exclusion filtering, coordinate clustering and date allocation, then checked route legs, then LLM assembly. Fail with an actionable coverage explanation when the supplied constraints are not feasible.
4. Resolve a validated result into the existing editable Plan structure, retaining permitted provenance and visible unknowns. Add an explicit live endpoint/readiness configuration and a generation timeout/job design. The preview PHP bridge has a short timeout and must not simply wrap a sequence of slower external calls.
5. Verify an actual three-day Rome request, attribution, failure recovery, editing/revalidation and account save/reopen with configured providers. Only then set live generation available in status/UI. Do not use passing mocked tests as proof of live generation.
6. Continue explainable selections, scoped edits and feedback/training work from the accepted backlog. Current retrieval, preference memory and model training remain separate features.

## Official integration references

- [OpenAI Responses quickstart](https://developers.openai.com/api/docs/quickstart)
- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [Google Places Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search)
- [Google Places fields and hours](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places)
- [Google Routes computeRoutes](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes)
- [Google Places policies](https://developers.google.com/maps/documentation/places/web-service/policies)

Run `npm run check:ai` and `npm run test:ai` to verify this boundary without provider keys or external requests. The complete Python suite currently contains 84 passing cases. The application checkpoint also passed 88 browser/model cases and GitHub CI before these isolated provider modules were added.
