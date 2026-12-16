# Stop ratings (feedback dataset)

Signed-in travellers can mark each planned stop of a **saved** trip as **Good fit** or **Not for me**. Pressing the chosen button again clears it. Guests, shared views and unsaved trips show no rating buttons.

## What is stored

Table `stop_ratings` (created by `backend/bin/migrate.php` and `database/001_initial.sql`), one row per rated stop:

- the owner (`user_id`) and trip (`trip_id`), both deleted with the account or trip;
- a snapshot of the stop taken from the saved trip on the server, never from the browser: place name, coordinates, source URL from the stop notes, city, day number, stop number, visit length;
- `rating` (1 or -1) and an optional plain-text `reason` (up to 200 characters).

## API

- `GET /api/ratings?trip_id=` returns `{ratings: {activity_id: {rating, reason}}}` for the signed-in owner only.
- `POST /api/ratings/set` with `{trip_id, activity_id, rating: 1 | -1 | 0, reason?}`. A trip or stop outside the caller's account returns 404. Free-time blocks and invalid values return 422. Limited to 300 changes per 10 minutes per account.

## Export

```
npm run export:ratings > ratings.csv
```

This writes CSV to standard output. Travellers and trips are pseudonymised with a salt that is new for every export, so a file cannot be joined to accounts or to another export. Reasons are left out unless `--with-reasons` is passed. Text that would run as a spreadsheet formula is neutralised.

## What this is not

No model is trained from these ratings yet, and the app does not claim to learn from them. They are the labelled dataset F5 requires before any training. A baseline (for example, rating rate per place category and city) and a held-out evaluation must be defined, and enough ratings collected, before a recommendation model replaces the current rules.
