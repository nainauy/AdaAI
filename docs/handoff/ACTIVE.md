# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07 09:25 UTC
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
- Status: **IN PROGRESS — server-side session revocation implemented; awaiting CI verification**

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
Run `47782772632`: https://github.com/nainauy/AdaAI/actions/runs/47782772632
- Compose config: passed
- API unit tests: passed
- Typecheck: passed
- Production build: passed
- Docker environment startup: passed
- E2E progressed through registration, duplicate rejection, authentication, mock chat, persistence, account isolation and logout cookie clearing.
- E2E then correctly exposed the pre-existing server-side logout defect: after logout, reuse of the old cookie still returned HTTP 200 instead of 401.
- This failure is the regression that the new server-side session implementation is intended to fix.
- No CI run after the session-revocation implementation has been verified yet.

## Immediate next actions
1. Inspect the CI run triggered by the latest session-revocation commits.
2. Confirm schema creation succeeds on a clean PostgreSQL volume and session rows are inserted on registration/login.
3. Confirm logout marks the session revoked and replaying the old token returns 401.
4. If CI fails, inspect the exact test output and service logs, fix, commit, and update this file.
5. If E2E passes, add direct tests for expired/revoked token behavior and review session cleanup/retention policy before proceeding to refresh tokens.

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
Start by checking CI for the latest branch head. Verify database migration, session insertion, auth middleware checks, and logout replay rejection. Do not claim the fix works until the E2E replay assertion passes. Keep this handoff current; do not merge or deploy.
