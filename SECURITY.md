# Security notes

Updated: 2026-12-17

## Authentication and authorization

- API authentication uses signed HS256 JWTs with an eight-hour lifetime. Passwords are stored using BCrypt. Production startup requires a stable `JWT_SECRET_BASE64` value containing at least 32 decoded bytes.
- Signed `roles` claims are normalized to the allowlisted `ROLE_USER` and `ROLE_ADMIN` authorities. AI provider routes require either role. `/api/admin/**` remains restricted to `ROLE_ADMIN`; user registration assigns `USER` only.
- Provider ownership is derived from the authenticated JWT subject. Controller requests do not accept a caller-supplied account ID. Provider queries and mutations include that owner ID.
- CORS allows only configured origins; production Render configuration names the Netlify application origin. Protected API routes require authentication.

## Provider secrets

- User provider keys are encrypted with AES-GCM and authenticated data binds ciphertext to the user UUID and provider ID. API listing/status responses omit encrypted credentials and plaintext keys. The frontend uses a password input and does not persist the key in browser storage.
- The encryption key is currently domain-separated and derived from the JWT signing secret. Rotating `JWT_SECRET_BASE64` makes stored provider keys unreadable; credential re-entry or a planned migration is required. A separately managed encryption key and rotation process are not implemented.
- Provider keys must not be placed in chat, Git, client-side environment variables, telemetry, or application logs. No provider key has been configured for this test run.

## Authorization regression

- A new public account previously received 403 from `/api/ai/status` and `/api/ai/providers`, while the existing demo account could load provider settings. The checked-in old filter chain did not explicitly map the AI route group to USER/ADMIN, and the behavior did not reproduce in local tests. The current patch explicitly authorizes USER/ADMIN on `/api/ai/**` and normalizes role claim formats to a strict allowlist.
- Local MockMvc tests verify user and admin access to provider routes, anonymous 401, regular-user 403 for admin routes, and owner ID derived from JWT subject. Public post-deploy new-user verification remains outstanding.

## Remaining security work

- Add rate limits and abuse controls to auth and AI endpoints; account recovery and email verification; external OAuth flow; JWT refresh/revocation; dedicated credential encryption key with rotation; provider request quotas/cost limits; automated dependency/security scanning; and public authorization retest.
