# Email and password reset

Travellers who forget their password ask for a link on the sign-in page ("Forgot password?").

## How it works

- `POST /api/auth/forgot` replies with the same message whether or not the account exists.
- When the account exists, it stores the SHA-256 of a random 256-bit token on the user (`users.reset_token_hash`, valid 30 minutes) and emails a link to `/reset-password#token=…`.
- The token travels in the URL fragment, so it never reaches server logs or other sites.
- `POST /api/auth/reset` checks the token, sets the new password (12–72 characters), clears the token so the link works once, and signs the traveller in.
- Requests are rate-limited per IP and per email.

## Sending email

Choose a sender with private configuration (`backend/.env` or server environment, never in Git):

| `MAIL_TRANSPORT` | What happens                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `log`            | Emails are written to `backend/storage/outbox/` (local development; `npm run dev` uses this by default).                                                                        |
| `resend`         | Emails go through [Resend](https://resend.com), whose free plan covers a small site. Also set `RESEND_API_KEY` and `MAIL_FROM` (an address on a domain you verified in Resend). |
| empty            | Email is off. The "Forgot password?" link is hidden.                                                                                                                            |

Owner setup for real email:

1. Create a free Resend account and verify your domain.
2. Create an API key.
3. Add these three lines to the server's private configuration:

```
MAIL_TRANSPORT=resend
RESEND_API_KEY=<your key>
MAIL_FROM=Itinerary <no-reply@your-domain>
```

Real Resend delivery has not been tested from this project yet. The browser tests cover the full flow with the `log` sender.

## Fixes found during the owner's Resend setup (18 December)

- `npm run dev` always set `MAIL_TRANSPORT=log`, overriding `backend/.env`. It now keeps the sender written in `backend/.env`; browser tests still use the outbox.
- `MAIL_FROM` in the documented form `Itinerary <no-reply@your-domain>` failed the address check, which turned email off. Both `name <address>` and a bare address are now accepted.
- Without a verified domain, use `MAIL_FROM=Itinerary <onboarding@resend.dev>`; Resend then delivers only to the account's own address.
- PHP on Windows has no trusted-certificate list, so every Resend call failed with "unable to get local issuer certificate" and the page said "The email could not be sent". On Windows the call now uses the system certificate store (`CURLSSLOPT_NATIVE_CA`); a refused send logs Resend's reason (never the key or the message) to the server log. Checked: Resend accepts the key.
