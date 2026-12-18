# Text-only itinerary changes and flight search

The later [real AI connection](real-ai-connection.md) implements configured AI building and compound text edits. Runtime activation still needs a private API key/credits. The source-preview and flight boundaries below remain applicable.

Checkpoint: 14 December 2026. This supersedes the manual editor described in older demonstration notes. The owner explicitly requested removal of manual itinerary editing and a simpler interface.

## Delivered flow

Home -> five-category questionnaire -> automatic itinerary preview. The itinerary has one day selector, one schedule, one map control and one change conversation. Costs and Flights have separate, purposeful tabs. Repeated overview/day cards, manual activity dialogs, manual day editor, trip-name form, budget-edit form and the Advanced tools link are removed. Old day/editor URLs redirect to the correct selected day and conversation. Legacy intake URLs now redirect to the written questionnaire; see [written worldwide planning](written-world-planning.md).

Type one change at a time. Examples:

- `In day 2 remove Pantheon`
- `Replace stop 1 with Trevi Fountain`
- `Add Colosseum`
- `Less walking`
- `Fill my free time` (adds the closest listed place not yet in the trip, only while the day is under its pace: a day already at 2 or 3 main stops keeps its rest and the reply says so)
- `Start this day at 10:30`
- `Rename trip to Summer in Rome`
- `Rename this day to History and coffee`
- `Set trip budget to 250`

A named day in the message takes precedence over the displayed day. The proposal names its target; Apply opens that day. Other days remain unchanged. Review individual before/after stops and timings before applying. Keep original discards a proposal; Undo restores the previous working plan. Saving to an account is still explicit, private and versioned. Internal database place-row IDs can change on a save; activity identities and the actual untouched-day content remain stable.

## Actual editing boundary

Default source-based edits (Catalog edits in example mode) use a small deterministic grammar. It is not an AI model and cannot understand arbitrary combined requests. Unsupported wording asks for clarification. A server-side OpenAI structured-output interpreter can map natural wording into the same eight bounded operations when explicitly activated. No real model call has been made for this checkpoint.

Add/replace selects an existing source-backed place in the trip's city. It rejects duplicates across the itinerary, exclusions, too many daily main stops, unknown paid admission on a zero budget and excessive pairwise distance. It preserves downtime and checks estimated transfers, visit durations, earliest start and 18:30 finish. A later existing start is retained. Unknown prices/hours remain unknown. Changes reset route-check provenance; they do not certify current opening hours or an actual walking route.

Less walking removes the main stop that most reduces the total straight-line distance estimate while keeping at least one main stop and the rest period. It does not claim an optimized road route, accessible transport or a live AI recommendation. The before/after proposal shows what is removed and how times change. Connected live retrieval/routing and broader AI optimization remain F2/F4 work.

## Flights

Flights reuses the itinerary destination and dates. Departure airport, one-way/return, adults and nonstop preference are meaningful flight-search inputs. The activity budget excludes airfares. Flight offers use the provider's actual currency; there is no implicit currency conversion.

**Real fares and hotel prices (18 December).** With the owner's free SerpApi key (`SERPAPI_API_KEY` in the private `.env.ai.local`; 250 searches a month, no card), `ai_service/live_prices.py` reads Google Flights and Google Hotels for the trip's own dates. The traveller's city becomes its own country's airport (Beirut -> BEY, Rafic Hariri). The itinerary's "Getting to" box shows up to three real fares (cheapest, fastest, next) with airline, flight numbers, times, stops and the checked date; the Flights tab searches by itself for the saved departure city and lists the same kind of offers; the Hotels tab and the itinerary checklist show each hotel's real price for the trip's nights (total and per night). A hotel price is used only when Google's answer sits at the same place (within 60 m, or 400 m with a shared name word). Every search is cached for 24 hours in `backend/storage/live-prices.json`. Nothing is booked: links open the same search on Google. With no key, an empty allowance or any error, the plain links remain and nothing is invented. Tests never call SerpApi.

**Price questions in the chat and the search budget (19 December).** A new trip uses about 2 searches: the "Getting to" flight search and the chosen hotel. Hotel suggestions are priced only when the Hotels tab opens; the Flights tab searches only on Find flights. SerpApi's account page (free) is read hourly; automatic prices stop when 10 searches are left, keeping those for chat questions. The chat recognises price questions ("find a cheaper flight", "a faster/direct flight under 500", "a cheaper hotel nearby", "a hotel closer to the Eiffel Tower") and answers from real Google Flights/Hotels results (`ai_service/price_chat.py`, `/v1/prices/ask`). A flight question reuses the "Getting to" search (no extra search) and either returns a better match or says the shown one is already the cheapest/fastest. A hotel question costs one search, keeps hotels rated 3.5/5 or more (no apartments), and returns the best match as a stay-change proposal with Apply/Undo, or says nothing cheaper/closer is listed. Ordinary edits mentioning a hotel ("a café near my hotel") stay normal edits.

When no live provider is configured, the page offers **Search current flights**, a Google Flights link containing the chosen route, dates and passenger count. It shows no invented fare cards and no inactive in-app search button. This is an external search, not an integrated quote or reservation.

The implemented private Python/PHP provider adapter uses **Duffel v2**: create a bounded live offer request, then retrieve at most five price-sorted offers. It accepts only live mode, validates airport/date scope, adult count, non-stop filters, segment connectivity, amounts, operating-carrier names and non-expired offers. It displays the operating airline, actual currency/total, airport-local segment times and check time. Fares are transient: not written to trips, chats, training data or local storage. There are no checkout, order creation, payments or ticket issuance endpoints. A search is not a reservation and final prices/baggage/conditions must be confirmed with the airline.

Amadeus Self-Service was considered during implementation but discarded after checking its July 2026 shutdown. No Amadeus adapter should remain in this checkpoint. See the [official portal notice](https://developers.amadeus.com/api-catalog). Duffel [offer requests](https://duffel.com/docs/api/offer-requests/create-offer-request), [live access](https://duffel.com/docs/guides/getting-started-with-the-dashboard), and [offer pricing/currency](https://duffel.com/docs/api/offers/get-offer-by-id) are the integration references.

## Activation remains pending

The application is usable without these credentials. In-app current fares and general natural-language interpretation are **not yet live-connected or smoke-tested**. Never treat mocked provider tests as proof of account access or airline coverage.

For a later activation session, provide these to the server process environment before `npm run dev`:

```text
# Optional real AI interpretation
AI_EDITS_ENABLED=1
OPENAI_API_KEY=<server-only credential>
AI_EDIT_MODEL=<explicit structured-output-capable model>

# Optional current flight offers
FLIGHTS_ENABLED=1
DUFFEL_ACCESS_TOKEN=<activated account's live token>
```

Keep secrets out of chat, Vite variables, source control and screenshots. These are process environment values, not the PHP database .env. Test-mode Duffel tokens do not enable the live button. Provider account activation, permissions, commercial terms and permitted spend need to be established before making any live calls. Automated browser tests explicitly disable both paid integrations; HTTP contract tests use mock transports.

## Demonstration and continuation

1. Run `npm run dev`, open Home and build the Rome example through the guided planner.
2. On day 1, type `In day 2 remove Pantheon`. Review; Apply opens day 2. Undo restores it.
3. Select day 2 and type `Replace stop 1 with Trevi Fountain`. Review the source and unknown prices. Try `Less walking` and see the removed stop before applying.
4. Open Flights, enter `BEY` and use Search current flights. Explain that integrated fare cards require live provider activation.
5. Sign in, wait for Saved in the header, reopen the trip and verify the edited schedule. Check mobile and desktop versions.

Next exact work: activate and smoke-test the real AI interpreter and Duffel live account with a bounded spend; then continue the F2 live places -> filtering -> compact groups -> checked routes -> LLM -> backend validation pipeline. Existing Google/OpenAI retrieval/assembly adapters are not yet public live generation. Training is still a distinct, unresolved academic requirement; this checkpoint does not train a model.
