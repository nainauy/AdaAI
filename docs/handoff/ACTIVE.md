# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07 09:55 UTC
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- Latest implementation commits:
  - `0dfd51d2a8dfa2935b603b4119042da057ed28b3` — bind Next standalone to 0.0.0.0
  - `079561350f60cb42c0b0d83eabfadeddde9a5f56` — API + Web readiness checks
  - `353d49e1697e779d3b51ef461191742bf8368e93` — persistent session token validation
  - `91f87f817bd51361446750dc78e1a4190d090ad3` — session table compatibility migration
  - `3081c110d10ee2ff1c8ae3e82249eecb5206d04d` — SQL schema migration
  - `e3d14fb86a555a85e12e6ac0e666b27151fa7949` — API logout revocation endpoint
  - `ac40ea915c6ef6a174e5a453cb150147f40542f3` — Web logout forwards token to API
- Status: **PHASE 1 E2E + SERVER-SIDE LOGOUT VERIFIED — continue with security hardening**

## Current work item
Complete Phase 1 E2E and validate server-side logout/session revocation.

## Completed implementation
- QA plan: `docs/QA_TEST_PLAN.md`
- Mock OpenAI-compatible provider: `tests/e2e/mock-provider.mjs`
- Isolated QA Compose override: `docker-compose.qa.yml`
- E2E suite: `tests/e2e/phase1.test.mjs`
- Handoff standard/template: `docs/HANDOFF.md`, `docs/HANDOFF_TEMPLATE.md`
- Next standalone server explicitly binds to `0.0.0.0`.
- E2E waits for API health and Web root readiness.
- JWTs now receive a UUID `jti`; session IDs/user IDs/expiry are persisted in PostgreSQL `auth_sessions`.
- Auth middleware now requires a matching, unrevoked, unexpired session record.
- API `POST /v1/auth/logout` revokes the current session.
- Web logout proxy forwards the HttpOnly cookie token to API logout, then clears the cookie.

## Verified CI evidence
Latest verified run: `47783322460` — https://github.com/nainauy/AdaAI/actions/runs/47783322460
- Compose config: passed
- API unit tests: passed
- TypeScript typecheck: passed
- Production build: passed
- Docker environment startup: passed
- Phase 1 E2E: passed
- Teardown: passed
- The E2E suite confirmed registration, duplicate rejection, authenticated access, unauthenticated rejection, mocked AI response, conversation persistence/history, cross-account isolation, logout cookie clearing, and replay of the old session being rejected with HTTP 401.
- This run is the verified evidence for the Web bind fix and server-side session revocation.

## Immediate next actions
1. Add focused API-level tests for missing, expired, malformed, and revoked tokens.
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

## Resume commands
```bash
git checkout feature/phase1-foundation
git pull --ff-only
git status --short --branch
git log -8 --oneline
```

Relevant files:
- `services/api-gateway/src/auth.ts`
- `services/api-gateway/src/db.ts`
- `services/api-gateway/src/index.ts`
- `database/schema/003_auth_sessions.sql`
- `apps/web/src/app/api/v1/auth/logout/route.ts`
- `tests/e2e/phase1.test.mjs`
- `.github/workflows/ci.yml`

## Handoff instruction
Start by checking the latest branch head and reading this file. The latest CI run is green and the Phase 1 logout replay assertion passes. Do not redo the completed E2E work. Continue with focused auth token edge-case tests, then session lifecycle APIs and abuse protections. Update this handoff after each milestone; do not merge or deploy.
