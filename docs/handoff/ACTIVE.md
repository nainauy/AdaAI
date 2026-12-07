# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07 08:48 UTC
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- Latest implementation commits:
  - Previous verified E2E: `fcfdec6c4cf57d10277d86be8c5cf32a5d215d97`
  - Current milestone: JWT authentication edge-case coverage (see latest branch commit)
- Status: **JWT AUTHENTICATION EDGE-CASE TESTS ADDED — CI VERIFICATION PENDING**

## Completed implementation
- Phase 1 registration, login, chat, conversation persistence/history, account isolation.
- JWTs receive a UUID `jti`; session IDs/user IDs/expiry persist in PostgreSQL `auth_sessions`.
- Auth middleware requires a matching, unrevoked, unexpired session record.
- API logout revokes the current session; Web logout forwards the HttpOnly cookie token and clears the cookie.
- Phase 1 E2E and logout replay rejection verified in CI run `47783322460`.
- Added a testable session lookup boundary to auth middleware without changing production database behavior.
- Added focused auth tests for missing/empty bearer tokens, malformed JWT, expired JWT, missing `jti`, revoked session, and successful active session identity attachment.

## Current CI verification
- Previous green run: `47783322460` — https://github.com/nainauy/AdaAI/actions/runs/47783322460
- New CI run is triggered by the current commit; verify API unit tests, typecheck, build, and Phase 1 E2E before marking this milestone green.

## Immediate next actions
1. Verify the CI run for this commit; fix any test/type/build regressions.
2. Add session lifecycle controls: list active sessions, revoke one session, revoke all sessions, and define retention/cleanup for expired rows.
3. Add rate limiting for registration/login and CSRF/Origin protections for cookie-authenticated browser routes.
4. Add password recovery and email verification flows only after abuse controls are in place.
5. Expand browser UX tests for desktop/mobile and complete production security/observability review.

## Known gaps
- Refresh-token lifecycle and session listing/device management.
- Session cleanup/retention job for expired rows.
- Password recovery and email verification.
- Rate limiting and CSRF/Origin protections.
- Browser UX tests for desktop/mobile.
- Production runtime/security/observability review.
- GitHub Runner / Cloudflare Runner integration is explicitly deferred; continue using GitHub Actions hosted CI for now.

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
- `services/api-gateway/src/db.ts`
- `services/api-gateway/src/index.ts`
- `database/schema/003_auth_sessions.sql`
- `apps/web/src/app/api/v1/auth/logout/route.ts`
- `tests/e2e/phase1.test.mjs`
- `.github/workflows/ci.yml`

## Handoff instruction
Read this file first. Verify the current commit's CI before continuing. Do not redo completed E2E work. Next implement session lifecycle APIs and abuse protections. Keep this handoff current after each milestone; do not merge or deploy without explicit instruction.
