# Backend and database

How the server side of the travel planner works: the PHP API, the MySQL database, the Python planning service, and how they keep accounts and trips safe.

## The three server parts

```mermaid
flowchart LR
  B[Browser<br/>React app] -- "HTTPS, session cookie + CSRF token" --> P[PHP API<br/>backend/]
  P -- "SQL (PDO, prepared statements)" --> D[(MySQL<br/>11 tables)]
  P -- "private loopback HTTP + shared token" --> Y[Python planning service<br/>ai_service/]
  Y -- "public data sources" --> S[Wikidata · OpenStreetMap · Open-Meteo<br/>OSRM walking routes · Gemini Free]
```

| Part             | Language                  | Job                                                                        | Local port     |
| ---------------- | ------------------------- | -------------------------------------------------------------------------- | -------------- |
| Frontend         | React + TypeScript (Vite) | Screens, forms, map, chat                                                  | 5180           |
| API              | PHP 8                     | Accounts, sessions, security checks, saving trips in MySQL                 | 8010           |
| Planning service | Python (FastAPI)          | Finds real places, groups them, checks walks, builds and edits itineraries | 8020 (private) |
| Database         | MySQL 8                   | Users, trips, days, activities, costs, ratings                             | 33319 (local)  |

The browser only ever talks to PHP. PHP is the single gatekeeper: it checks who you are, then either answers from MySQL or forwards a planning request to Python. The Python service is not reachable from outside. It listens on the loopback address only and refuses any request without the shared token (`AI_SERVICE_TOKEN`).

## PHP API (`backend/`)

```
backend/
├── public/        web root: index.php routes every /api/... request; router.php is for the dev server
├── src/           one file per responsibility (below)
├── bin/           command-line tools: setup.php, migrate.php, catalog.php, export-ratings.php
└── storage/       private runtime files (sessions, rate-limit counters, profile pictures); not in git
```

| File in `src/`                                        | Responsibility                                                          |
| ----------------------------------------------------- | ----------------------------------------------------------------------- |
| `bootstrap.php`                                       | Loads configuration and opens the PDO database connection               |
| `http.php`                                            | JSON responses, errors, CSRF and same-origin checks                     |
| `session.php`                                         | Secure session cookie, sign-in state, session rotation                  |
| `auth.php`                                            | Register, sign in, sign out (bcrypt passwords)                          |
| `google_auth.php`                                     | Sign in with Google (verified Google ID token)                          |
| `email_verify.php`, `password_reset.php`, `mail.php`  | One-time email links for confirming an email and resetting a password   |
| `profile.php`                                         | Profile picture, name, password change, account deletion                |
| `plans.php`                                           | Saving, listing, opening and deleting trips (transactions and versions) |
| `trip_details.php`                                    | Validates a trip's dates, budget and destination                        |
| `sharing.php`                                         | Read-only share links                                                   |
| `ratings.php`                                         | "Good fit / Not for me" ratings on stops                                |
| `planning.php`, `ai_jobs.php`                         | Forwards build and edit requests to the Python service                  |
| `destinations.php`, `catalog.php`, `seed_catalog.php` | Destinations, interests and the reference catalog                       |
| `rate_limit.php`                                      | Limits repeated attempts (for example sign-in and lookups)              |

### Main API routes

| Group                | Routes                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session and accounts | `GET /api/session`, `POST /api/auth/register`, `/api/auth/login`, `/api/auth/google`, `/api/auth/logout`, `/api/auth/forgot`, `/api/auth/reset`, `/api/auth/verify-email` |
| Profile              | `/api/account/avatar` (+ `/save`, `/remove`), `/api/account/name`, `/api/account/password`, `/api/account/delete`                                                         |
| Trips                | `GET /api/trips`, `POST /api/trips/save`, `/api/trips/remove`, `/api/trips/share`, `/api/trips/unshare`, `GET /api/shared`                                                |
| Planning             | `/api/planning/jobs` (start a build), `/api/planning/job` (progress), `/api/planning/cancel`, `/api/planning/edit`                                                        |
| Trip tools           | `/api/weather`, `/api/packing`, `/api/hotels/pick`, `/api/hotels/browse`, `/api/flights/search`, `/api/getting-there`, `/api/nearby`, `/api/airports`                     |
| Ratings              | `GET /api/ratings`, `POST /api/ratings/set`                                                                                                                               |

## Security

- **Passwords** are hashed with bcrypt (cost 12) and are never stored or logged in plain text. Hashes are upgraded automatically on sign-in.
- **Sessions** use an HTTP-only, SameSite=Lax cookie (Secure on HTTPS). The session ID is regenerated on sign-in. Changing the password ends every other session.
- **CSRF**: every request that changes data must send the session's CSRF token and come from the same origin. Tokens are compared in constant time (`hash_equals`).
- **Ownership**: every trip query filters by the signed-in `user_id` from the server session. Nothing the browser sends can open another account's trip.
- **SQL injection**: all queries are PDO prepared statements.
- **One-time tokens** (email confirmation, password reset, share links) are random, stored only as SHA-256 hashes, and expire.
- **Rate limits** slow down guessing and abuse: 8 sign-in attempts per account and 50 per address every 15 minutes, plus limits on registration, email links, planning jobs and place lookups (a `429 Too many attempts` reply).
- **Uploads**: profile pictures must be real JPEG, PNG or WebP images (checked by their file signature and dimensions), at most 400 KB, and are served only to their owner.
- **Secrets** (database password, API keys) live in git-ignored `.env` files, never in the code.

## Saving a trip safely

`POST /api/trips/save` writes a whole trip (the trip, its days, its activities and their costs) in **one database transaction**:

1. Lock the trip row (`SELECT … FOR UPDATE`).
2. Compare the trip's `version_no` with the version the browser started from. If someone saved it in another tab meanwhile, reply `409 Conflict` instead of overwriting.
3. Validate everything: dates, budget, activity order and times, costs and coordinates.
4. Replace the days and activities, then increase `version_no`.
5. Commit. If any step fails, the transaction rolls back and the database is unchanged.

This is called _optimistic locking_. Deleting a trip uses the same version check.

## Database (`database/`)

`database/001_initial.sql` creates the schema. `backend/bin/setup.php` builds a fresh database from it, and `backend/bin/migrate.php` upgrades an older database in place (it adds the later columns, such as Google sign-in and email confirmation, only if they are missing).

```mermaid
erDiagram
  users ||--o{ trips : owns
  users ||--o{ stop_ratings : gives
  destinations ||--o{ trips : "is visited in"
  destinations ||--o{ places : contains
  trips ||--o{ trip_interests : has
  interests ||--o{ trip_interests : "is chosen in"
  trips ||--o{ itinerary_days : "is split into"
  itinerary_days ||--o{ activities : holds
  places |o--o{ activities : "is visited by"
  activities ||--o{ activity_costs : costs
  cost_categories ||--o{ activity_costs : groups
  trips ||--o{ stop_ratings : "is rated in"
```

| Table             | What it stores                                                                                           | Key rules                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `users`           | Name, email, bcrypt password hash, Google ID, email-confirmation and reset token hashes                  | Email unique; Google ID unique                                       |
| `destinations`    | Cities: name, country code, time zone, coordinates (JSON)                                                | One row per city + country                                           |
| `interests`       | Interest names (museums, food, nature…)                                                                  | Name unique                                                          |
| `cost_categories` | The three cost kinds: activity, food, local travel                                                       | Only those three codes allowed (CHECK)                               |
| `trips`           | Owner, destination, title, dates, budget, currency, written preferences (JSON), version, share-link hash | Belongs to a user; `end_date >= start_date`; budget ≥ 0; version > 0 |
| `trip_interests`  | Which interests a trip has (many-to-many)                                                                | Composite primary key                                                |
| `itinerary_days`  | One row per day of a trip                                                                                | One row per trip + date                                              |
| `places`          | Real places with coordinates and opening hours                                                           | Coordinates must be valid latitude/longitude                         |
| `activities`      | Each stop in a day: title, start and end time, order, walking minutes before it                          | Order unique per day; end after start; origin is `ai` or `user`      |
| `activity_costs`  | Estimated cost of an activity per category, with its source                                              | Amount ≥ 0                                                           |
| `stop_ratings`    | A traveller's 👍/👎 on a stop, with a short reason                                                       | One rating per stop per trip; value is −1 or +1                      |

### Design choices worth mentioning

- **Normalised to third normal form:** days, activities and costs are separate tables linked by foreign keys, not one big text column.
- **Integrity in the database itself:** foreign keys, UNIQUE constraints and CHECK constraints (dates, budget, times, coordinates) reject bad data even if the code had a bug.
- **Cascades:** deleting a trip deletes its days, activities, costs, interests and ratings (`ON DELETE CASCADE`). Users and destinations use `RESTRICT`, so they cannot be removed while trips still point to them; account deletion removes the trips first, inside a transaction.
- **JSON only where the shape varies:** a trip's written preferences and a city's location details are JSON; everything you query or join on is a normal column.
- **Indexes** on the common lookups: a user's trips by save time (`ix_user_saved`) and a day's activities by start time (`ix_day_start`).

## Python planning service (`ai_service/`)

PHP sends the five planning answers. Python builds the itinerary in fixed stages, and the AI may only arrange places the code has already found and checked:

1. **Find real places** for the city from Wikidata, Wikipedia and OpenStreetMap (`discovery.py`).
2. **Filter** out what the traveller wants to avoid and keep what matches their interests (`generation.py`).
3. **Group** places that are close together into days (`generation.py`, `geography.py`).
4. **Check walking legs** with OSRM foot routing.
5. **Assemble** the day order with Gemini Free (`gemini.py`), or with the rule-based planner when no AI key is set (`planner.py`).
6. **Validate** the result on the server: every place must come from step 1, times must fit, and nothing is invented (`live_contract.py`, `models.py`).

Chat changes ("make day 2 lighter") follow the same rule. The AI proposes operations, Python checks every one against the real places (`change_requests.py`, `edits.py`), and the traveller sees the change before it is applied. Changes are all or nothing.

## Running it

```sh
npm ci
npm run dev          # starts MySQL (port 33319), PHP (8010), Python (8020) and the app (5180)
```

- New database: `php backend/bin/setup.php`.
- Upgrade an existing one: `php backend/bin/migrate.php`.
- Stop the local database: `python scripts/local_db.py stop`.

## Questions you may be asked

**Why three server parts instead of one?**
PHP and MySQL handle what must be dependable and secure: accounts, sessions, saving. Python is better for the data and AI work: place search, geography and model calls. Keeping Python private behind PHP means one place enforces security.

**How do you stop one user from seeing another's trips?**
Every trip query includes `WHERE user_id = ?` with the ID from the server session, never from the request. The tests include account-isolation checks.

**What happens if two tabs save the same trip?**
The second save carries an old `version_no`, so the server replies `409 Conflict` instead of overwriting. The transaction guarantees a trip is never half-saved.

**Are passwords safe if the database leaks?**
Only bcrypt hashes are stored (cost 12, salted), and reset and confirmation tokens are stored as SHA-256 hashes, so a leaked table does not reveal usable secrets.

**Does the AI make things up?**
It can only choose from places the code found in real sources. The server rejects any place, time or price that was not supplied. Without an AI key the app still works with the rule-based planner.

**Where would this run in production?**
The React build, the PHP API and MySQL on one HTTPS server, with the Python service on the same machine bound to localhost.
