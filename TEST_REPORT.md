# Test report

Updated: 2026-12-17

## Authorization fix

- Fresh Java 21 Docker build: `mvn -B test package` passed, **17 tests, 0 failures, 0 errors**.
- Regression coverage verifies USER and ADMIN access to `/api/ai/**`, anonymous provider access returns 401, USER is denied `/api/admin/**`, provider settings are scoped to the JWT subject, and the save response does not include the API key.
- Role-claim unit coverage accepts `USER`/`ROLE_USER` and `ADMIN`/`ROLE_ADMIN`, and rejects unknown role values.
- Local Docker/PostgreSQL smoke test applied/validated V3, registered a new USER, and observed `/api/ai/providers` 200, `/api/ai/status` 200 (`configured=false`), and `/api/admin/summary` 403.

## Earlier checks that still apply

- Frontend `npm run lint` and `npm run build` passed after the provider settings implementation. The security patch changes backend Java only.
- The live public frontend provider settings page previously loaded for the existing demo account. Backend `/api/health` and PostgreSQL were healthy. A separate new public account returned 403 for both AI routes before this patch.

## Not verified in this run

- Public new-user authorization after this fix deploys, any real cloud provider request, streaming, model switching against a live credential, provider quotas/fallback, and credential save/delete against the public database.
- Camera/microphone hardware permissions, speech recognition/TTS, LiveKit/WebRTC voice flow, resume PDF/DOCX parsing/export, RAG, coding execution, and the full browser E2E acceptance flow.

No API credential was used or exposed during testing.
