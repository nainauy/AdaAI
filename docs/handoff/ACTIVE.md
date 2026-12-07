# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07 09:55 UTC
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- Latest commit: see current branch head.
- Status: **SESSION LIFECYCLE API IMPLEMENTED — CI VERIFICATION PENDING**

## Completed implementation
- Phase 1 registration, login, chat, conversation persistence/history, and account isolation.
- JWTs use UUID `jti`; session ID, user ID, creation and expiry persist in PostgreSQL `auth_sessions`.
- Auth middleware requires a matching, unrevoked, unexpired server-side session.
- Logout revokes the current session; Web logout forwards the HttpOnly cookie token and clears the cookie.
- Previous Phase 1 E2E passed in CI run `47783695339`.
- JWT edge-case tests cover missing/empty bearer, malformed/expired JWT, missing `jti`, revoked session, and active session.
- Fixed test module initialization to avoid top-level await under the API gateway's CommonJS test transform.
- Added `GET /v1/auth/sessions` to list the authenticated user's active sessions and mark the current session.
- Added `DELETE /v1/auth/sessions/:sessionId` to revoke one active session belonging to the authenticated user.
- Added `POST /v1/auth/sessions/revoke-all` to revoke all active sessions, including the current one.
- Session list request prunes rows expired for more than 30 days; this is opportunistic cleanup, not a guaranteed scheduled retention job.

## CI history
- Previous green baseline: `47783695339` — https://github.com/nainauy/AdaAI/actions/runs/47783695339
- JWT edge-case commit `d3c66bd64004cb5a3fb8b3af9785494d2e33bb91` failed because the test file used top-level await with the CommonJS tsx transform. This has been corrected.
- Verify the newest commit's unit tests, typecheck, build and E2E before treating the current milestone as green.

## Immediate next actions
1. Verify CI for the latest commit and fix regressions.
2. Add Web BFF routes/UI for session list, single-session revoke, and revoke-all; after revoke-all clear the browser cookie.
3. Add rate limiting for registration/login and CSRF/Origin protections for cookie-authenticated browser routes.
4. Add a reliable scheduled retention cleanup mechanism for expired sessions.
5. Add password recovery and email verification after abuse controls are in place.
6. Expand browser UX tests for desktop/mobile and complete production security/observability review.

## Known gaps
- Web UI/BFF for session management is not yet implemented.
- Refresh-token lifecycle and session/device metadata.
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
- `apps/web/src/app/api/v1/auth/logout/route.ts`
- `tests/e2e/phase1.test.mjs`
- `.github/workflows/ci.yml`

## Handoff instruction
Read this file first. Verify the latest CI run before continuing. Do not redo completed E2E work. Next add the Web BFF session-management routes/UI and abuse protections. Do not merge or deploy without explicit instruction.
