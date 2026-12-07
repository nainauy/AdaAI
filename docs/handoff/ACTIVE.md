# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07 10:25 UTC
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- Latest commit: see current branch head.
- Status: **SESSION MANAGEMENT UI + API + WEB BFF IMPLEMENTED — CI VERIFICATION PENDING**

## Completed implementation
- Phase 1 registration, login, chat, conversation persistence/history, and account isolation.
- JWTs use UUID `jti`; session ID, user ID, creation and expiry persist in PostgreSQL `auth_sessions`.
- Auth middleware requires a matching, unrevoked, unexpired server-side session.
- Logout revokes the current session; Web logout forwards the HttpOnly cookie token and clears the cookie.
- JWT edge-case tests cover missing/empty bearer, malformed/expired JWT, missing `jti`, revoked session, and active session.
- Fixed auth test initialization to avoid top-level await under the API gateway's CommonJS tsx transform.
- API endpoints:
  - `GET /v1/auth/sessions` lists active sessions and marks the current session.
  - `DELETE /v1/auth/sessions/:sessionId` revokes one active session owned by the caller.
  - `POST /v1/auth/sessions/revoke-all` revokes all active sessions, including the current session.
- Session list request opportunistically prunes rows expired for more than 30 days; a scheduled cleanup is still needed.
- Web BFF endpoints:
  - `GET /api/v1/auth/sessions`
  - `DELETE /api/v1/auth/sessions/:sessionId`
  - `POST /api/v1/auth/sessions/revoke-all` and clear the HttpOnly browser cookie on success.

## CI history
- Previous green baseline: `47783695339` — https://github.com/nainauy/AdaAI/actions/runs/47783695339
- JWT edge-case commit `d3c66bd64004cb5a3fb8b3af9785494d2e33bb91` failed because its test file used top-level await with the CommonJS tsx transform.
- Follow-up commit corrected test initialization and added session lifecycle APIs. Verify latest run for unit tests, typecheck, build and E2E before marking green.

## Immediate next actions
1. Verify CI for the latest commit and fix regressions.
2. Add a Session Management screen in the web app to list active devices/sessions, revoke one session, and revoke all sessions.
3. Add rate limiting for registration/login and CSRF/Origin protections for cookie-authenticated browser routes.
4. Add a reliable scheduled retention cleanup mechanism for expired sessions.
5. Add password recovery and email verification after abuse controls are in place.
6. Expand browser UX tests for desktop/mobile and complete production security/observability review.

## Known gaps
- Session list UI shows session IDs/timestamps; user-agent, IP address and friendly device fingerprint are not yet captured.
- Refresh-token lifecycle and session/device metadata (user agent, IP, device label).
- Scheduled session cleanup; current cleanup is opportunistic.
- Password recovery and email verification.
- Rate limiting and CSRF/Origin protections.
- Browser UX tests and production runtime/security/observability review.
- GitHub Runner / Cloudflare Runner integration is deferred; continue using GitHub Actions hosted CI.

## Resume commands
```bash
git checkout feature/phase1-foundation
git pull --ff-only
git status --short --branch
git log -8 --oneline
```

Relevant files:
- `services/api-gateway/src/auth.ts`
- `services/api-gateway/test/auth.test.ts`
- `services/api-gateway/src/validation.ts`
- `services/api-gateway/src/index.ts`
- `services/api-gateway/test/validation.test.ts`
- `services/api-gateway/src/db.ts`
- `database/schema/003_auth_sessions.sql`
- `apps/web/src/app/api/v1/auth/sessions/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/[sessionId]/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/revoke-all/route.ts`
- `tests/e2e/phase1.test.mjs`
- `.github/workflows/ci.yml`

## Handoff instruction
Read this file first. Verify latest CI before continuing. A type error exposed the test injection callback as a Fastify hook argument; the production authenticate hook now has exactly two arguments, while tests call a separate authenticateWithSessionLookup helper. Next add the Session Management UI and abuse protections. Do not merge or deploy without explicit instruction.
