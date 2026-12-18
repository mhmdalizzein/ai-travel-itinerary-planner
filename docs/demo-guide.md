# Demo guide

A ten-minute walkthrough of the working product. Every step below runs without paid services. Steps marked *(needs setup)* need the owner's own free accounts.

## Before the demo

```
npm run dev
```

Open http://localhost:5180. The first build for a city not in the built-in list can take up to about 30 seconds while Wikidata is asked; popular cities (Lisbon, Kyoto, Rome, Istanbul, Paris, New York and others) are instant.

## 1. Plan a trip (3 min)

1. On Home, type **Lisbon** and choose **Plan this trip**.
2. Dates: three or four days. Budget: **600 EUR**. Interests: *history, local food, viewpoints and tiles*.
3. Day style: tap **Two main sights a day**. Leave "Where are you staying?" empty.
4. Skip the exclusions, review, **Build itinerary**.

Point out: each day leads with a well-known sight (Jerónimos Monastery and Belém, the castle and Alfama), two main stops, a long lunch and free-time block at lunchtime, walking estimates, the map, and the weather line labelled with its source.

## 2. Pick a hotel for the budget (2 min)

1. Open **Hotels**. "Picked for your budget" explains the class: about €150 a day gives mid-range 3–4★ hotels near the middle of the plan.
2. **Check prices** opens Booking.com with the hotel and dates filled in. Prices are the provider's live prices, not ours.
3. Choose **Start my days here** on one hotel. The chat opens with "I'm staying at ..." written; choose **Preview change**, review the before/after table (each day's leave-by time), then **Apply changes**.

## 3. Change the plan by writing (2 min)

In the chat, try:

- *On day 2, remove stop 2*
- *Start day 1 at 10:30*
- *Less walking*

Each shows a preview first; **Keep original** and **Undo** are always available.

## 4. Flights and packing (1 min)

- **Flights:** type your home city, pick an airport chip, and open Kayak or Skyscanner with the route, dates and travellers filled in.
- **Packing:** the list follows the weather and the plans; ticks are remembered for this trip.

## 5. Save, share and rate (2 min)

1. Create an account (or sign in). The trip saves itself; the header shows **Saved** with a check.
2. **Copy share link** and open it in a private window: read-only, with private notes removed. **Turn off link** disables it.
3. Back on the itinerary, mark a stop **Good fit** or **Not for me**. Ratings stay in the account; `npm run export:ratings` writes the pseudonymised dataset.

## What to say about limits

- Opening hours and admission are not verified; the plan says "To confirm".
- Walking and transit times are estimates unless a route is marked checked.
- Fares and hotel prices are shown only on the providers' sites; nothing is booked or paid in the app.
- Ratings are collected for a future recommendation model; nothing has been trained yet.

## *(needs setup)*

- **AI planning and edits:** `npm run setup:gemini` with a free Gemini key (see docs/free-ai-options.md), then restart. Builds then show "Starting AI planning…" and edits accept free-form requests.
- **Google sign-in:** docs/google-sign-in.md.
- **Password reset emails:** docs/email-and-password-reset.md. Without it, reset links are written to `backend/storage/outbox` in development.
