# How itineraries are planned

## The five questions

1. Where and when (and where the traveller starts from)
2. Budget and interests, in their own words
3. How the days should feel, and where they are staying (optional)
4. Things to skip
5. Review, then build

## The pipeline

The order is fixed, and the AI is only one step in it:

| Step           | What happens                                                                              | Why                                         |
| -------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1. Find places | Real places for the city from Wikidata, Wikipedia and OpenStreetMap                       | Every stop exists and has coordinates       |
| 2. Filter      | Remove what the traveller wants to skip; rank by their interests                          | Personal and respectful of exclusions       |
| 3. Group       | Cluster nearby places into days                                                           | Short walks, no zig-zagging across the city |
| 4. Check walks | Walking time between stops from OSRM foot routing                                         | Realistic timings                           |
| 5. Assemble    | Gemini Free orders the day and adds meals at named places, using only the supplied places | Natural, readable days                      |
| 6. Validate    | The server rejects any invented place, impossible time or unsupported price               | The AI cannot make things up                |

Without an AI key, step 5 uses a rule-based planner, and the app never labels that output as AI.

## Changing a trip by chat

The traveller writes a change ("make day 2 lighter", "find a cheaper hotel"). The AI turns it into a list of operations. Python checks each one against real places, and the traveller sees the change before applying it. A change applies completely or not at all, and can be undone. The chat reads the last few messages, so follow-ups make sense.

## Free AI only

The app uses Google Gemini's free tier. The launcher enforces free-only mode, so there is no paid fallback. Keys stay in a git-ignored file on the server and never reach the browser. Set it up with `npm run setup:gemini`, then `npm run verify:gemini`.

## What is real and what is estimated

| Real, from sources                                                  | Estimated and labelled                         |
| ------------------------------------------------------------------- | ---------------------------------------------- |
| Places, coordinates, Wikipedia photos                               | Meal and entry costs when no price is listed   |
| Hotels from OpenStreetMap, with Google Hotels prices when available | Walking times (OSRM estimates, not guaranteed) |
| Flight fares from Google Flights, when available                    | Train and coach times between cities           |
| Weather forecast (Open-Meteo)                                       |                                                |

The app does not book or take payment. Flight and hotel links open the provider's own live search.
