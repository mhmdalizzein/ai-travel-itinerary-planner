# Continue with Google

The **Create account** page shows **Continue with Google** once a Google OAuth client ID is configured. The Sign in page doesn't (owner's choice, 18 December). The same button also signs in travellers who already made their account with Google. The button is requested in English (`hl=en`, `locale: 'en'`); otherwise Google follows the browser's language. Without one, the button stays hidden and email sign-in works as before.

## How it works

1. The page loads Google Identity Services (`https://accounts.google.com/gsi/client`) only on the sign-in pages, in popup mode.
2. Google returns a signed ID token to the page, which posts it with the CSRF token to `POST /api/auth/google`.
3. PHP (`backend/src/google_auth.php`) checks the token locally before trusting anything in it:
   - the RS256 signature, against Google's published keys (cached for an hour and refreshed once when the key id is unknown);
   - issuer, audience (your client ID), expiry and issue time;
   - that Google has verified the email.
4. The account is chosen in this order:
   - **Known Google account:** the user whose `users.google_sub` matches signs in.
   - **Existing email account:** it gets linked, because Google has verified the address.
   - **New traveller:** an account is created with an unusable random password, so they sign in with Google.

   If an email is already linked to a different Google account, sign-in is refused.

The client ID is public, not a secret; no client secret is needed or stored.

## Owner setup (about 10 minutes, free)

1. Open [Google Cloud Console](https://console.cloud.google.com/) → create or choose a project.
2. Go to **Google Auth Platform → Branding**. Fill in the app name and support email; the audience can stay "External" in testing mode.
3. Go to **Clients → Create client**, choose type **Web application**, and set:
   - Authorized JavaScript origins: `http://localhost:5180`, `http://127.0.0.1:5180`, plus your real domain once deployed;
   - no redirect URI is needed (popup mode).
4. Copy the client ID (it ends in `.apps.googleusercontent.com`) into `backend/.env`:
   ```
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   ```
5. Restart `npm run dev`. The button appears on `/register`.

Existing databases get the `users.google_sub` column from `php backend/bin/migrate.php`, which `npm run dev` already runs; new installs get it from `database/001_initial.sql`.

## Tests

`tests/frontend/google-sign-in.spec.ts` generates an RSA key when it runs, and the test server trusts that key (`GOOGLE_CERTS_URL` in `scripts/dev.mjs --test`). The tests cover:
- account creation and linking;
- conflicting Google accounts;
- forged, foreign-audience, wrong-issuer, expired, unverified and malformed tokens;
- the missing CSRF token;
- the email form recovering after a failed attempt.

The owner's client ID was added to `backend/.env` on 18 December (origins `http://localhost:5180` and `http://127.0.0.1:5180`, testing mode, so only listed test users can sign in).
