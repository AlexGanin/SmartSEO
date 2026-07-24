# ADR 0001: Cookie auth, refresh rotation and CSRF

- Status: accepted
- Date: 2026-07-23
- Scope: Stage 1

## Context

Smart SEO has a Next.js web client and a NestJS business API on explicitly configured origins. Stage 1 needs email/password login, sessions that survive a page reload, immediate logout, refresh-token replay detection, and protection for every cookie-authenticated mutation. Authentication tokens must not be readable by frontend JavaScript or stored in browser storage.

## Decision

The API issues two host-only `HttpOnly` cookies:

- a 15-minute HS256 access JWT containing `sub`, `sid`, `jti`, `iat`, and `exp`;
- a 30-day opaque 256-bit refresh token.

The access JWT is signed with `ACCESS_TOKEN_SECRET`. Roles are not embedded in it. Every authenticated request verifies the JWT and confirms that the referenced database session is active and unexpired.

Only an HMAC-SHA-256 digest of each refresh token, keyed by `REFRESH_TOKEN_SECRET`, is stored in `AuthSession`. A refresh rotates the token in a serializable transaction and links the predecessor to its successor. Reuse of a replaced or revoked token revokes the complete token family. Logout revokes the current session and clears auth cookies.

Production cookies use the `__Host-` prefix, `Secure`, `SameSite=Lax`, `Path=/`, and no `Domain`. Development uses host-only cookies without `Secure` or the reserved prefix so plain HTTP works locally. Production startup rejects missing, short, equal, or development-placeholder secrets.

Mutation requests use signed double-submit CSRF protection:

1. `GET /api/v1/auth/csrf` returns the raw CSRF token and sets its signed, host-only, `HttpOnly` cookie.
2. The typed web client keeps only this CSRF token in memory and sends it as `X-CSRF-Token`.
3. The API validates the signed token/cookie pair using `CSRF_SECRET`.
4. The API also requires an exact `Origin` match with the normalized `WEB_URL` for every `POST`, `PATCH`, and `DELETE`, including login, refresh, and logout.

CORS allows only `WEB_URL` and credentials. Login is rate-limited to five attempts per minute per client address. Passwords use Argon2id with 64 MiB memory, three iterations, one lane, and a 32-byte hash.

Production startup requires an HTTPS `WEB_URL`. Express trusts no forwarded client
address by default; deployments behind a reverse proxy must configure the exact
integer hop count through `TRUST_PROXY_HOPS`. This keeps rate limiting bound to the
actual client without accepting arbitrary `X-Forwarded-For` values.

## Consequences

- Database session lookup adds one query to authenticated requests but makes logout and replay revocation immediate.
- Refresh requests are stateful and require PostgreSQL transactions.
- Frontend code never observes access or refresh tokens.
- A browser must first obtain a CSRF token before any mutation; the typed client performs this automatically.
- The web client discards its in-memory CSRF token after every refresh attempt because
  the token binding can change on either successful rotation or failed session recovery.
- Multiple API origins are intentionally unsupported until the cookie and CORS model is explicitly revisited.

## Rejected alternatives

- Browser storage for bearer tokens: exposes tokens to JavaScript and increases XSS impact.
- Long-lived access JWT without a server session check: cannot provide immediate revocation.
- Plaintext refresh tokens in PostgreSQL: turns a database disclosure into active sessions.
- Origin-only or `SameSite`-only CSRF defenses: useful defense in depth, but not the explicit signed token proof selected for Stage 1.
- Passport, NextAuth/Auth.js, and Next.js API routes: unnecessary for the current email/password flow and would blur the NestJS business API boundary.
