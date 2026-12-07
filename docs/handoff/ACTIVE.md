# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07
- Repository: https://github.com/nainauy/AdaAI
- Active branch: `feature/phase1-foundation`
- Latest implementation commit: `c9c6626fcd32a3d7bf78e96d2bb735203a2dcb2c` — email action token consumption guard tests added
- Latest completed CI: [Run #116 — PASSED](https://github.com/nainauy/AdaAI/actions/runs/47868250067), validating commit `3b5da435754cad0014e4538838d75cbe17a3086c` (API unit/PostgreSQL migration integration, typecheck, build, Phase 1 E2E, desktop/mobile Playwright)
- CI status for `c9c6626fcd32a3d7bf78e96d2bb735203a2dcb2c`: no workflow run/status is visible yet; verify before treating this test-only commit as green. Earlier migration baseline: [PostgreSQL 17 integration + full Phase 1 validation — PASSED](https://github.com/nainauy/AdaAI/actions/runs/47863288796)
- Previous verified baseline: `d77549320ec0502642d6ee2d0576087b154d7968`
- Previous CI: [Run #84 — PASSED](https://github.com/nainauy/AdaAI/actions/runs/47813894361)
- Previous CI: [Run #91 — PASSED](https://github.com/nainauy/AdaAI/actions/runs/47836380220)
- CI #93: PASSED (15 steps; unit tests, typecheck, build, E2E, desktop/mobile browser QA) for the unit-test-only change.
- PostgreSQL 17 integration validation is GREEN on CI Run #47863288796. Both fresh install and legacy `001_initial.sql` upgrade tests passed; the complete validation job also passed API unit tests, typecheck, build, Phase 1 E2E, and desktop/mobile Playwright QA.
- Email-auth API/BFF/UI are now wired: registration requests a verification email; endpoints cover verify/resend/forgot/reset; Web pages cover verification, forgot password, and reset password. Tokens are SHA-256 hashed, single-use and 30-minute expiry; reset revokes all sessions. API/UI validation is pending on CI Run #47868250067.
- Duplicate migrations `002_auth_password.sql` and `005_session_device_metadata.sql` were removed; canonical migrations `002_password_hash.sql` and `005_auth_session_metadata.sql` remain.

## Current status

- Foundation API/unit/E2E and expanded Desktop/Mobile Browser QA were green on CI #84 (13 validation steps).
- Formal ordered migration runner, focused unit tests, and PostgreSQL 17 fresh/legacy integration tests are complete. CI Run #47863288796 passed all 19 validation steps, including typecheck, build, E2E, and desktop/mobile browser QA.
- Migration runner uses a PostgreSQL session advisory lock, sorted numbered SQL files, one transaction per migration, a `schema_migrations` ledger, SHA-256 checksums, and rejects edits to already-applied migrations.
- Added `002_password_hash.sql` and `005_auth_session_metadata.sql`; existing `001`, `003`, and `004` remain idempotent and are replay-safe for existing volumes.
- API startup now delegates schema initialization to `migration-runner.ts`; API runtime image includes the SQL migration directory at `/app/migrations`.
- Existing Docker/Postgres named volumes are not deleted or reset. No production deployment or main-branch merge has occurred.

## Completed implementation before this handoff

- Registration, login, chat completion, conversation persistence/history, and account isolation.
- JWTs use UUID `jti`; session ID, user ID, creation and expiry persist in PostgreSQL `auth_sessions`.
- Auth middleware requires a matching, unrevoked, unexpired server-side session.
- Logout revokes the current session; Web logout forwards the HttpOnly cookie token and clears the cookie.
- JWT edge-case tests cover missing/empty bearer, malformed/expired JWT, missing `jti`, revoked session, and active session.
- API session endpoints: list sessions, revoke one owned active session, and revoke all sessions.
- Web BFF session endpoints and Session Management UI include current-device indicator, single-session revoke, revoke-all, and mobile layout.
- Same-Origin guard protects login, registration, logout, session revoke, revoke-all, chat completion, and conversation creation.
- Distributed PostgreSQL-backed rate limiting covers registration and login IP/email buckets; responses include HTTP 429 and `Retry-After`.
- Retention cleanup uses a transaction-scoped advisory lock; raw IP and User-Agent are not persisted or exposed in the sessions API.
- CI includes API unit tests, typecheck/build, Phase 1 E2E, and desktop/mobile Playwright browser tests.

## Immediate next actions

1. Verify CI for latest commit `c9c6626fcd32a3d7bf78e96d2bb735203a2dcb2c`; new unit coverage asserts token hashing, purpose scoping, atomic-consumption guards (`consumed_at IS NULL`, `expires_at > now()`), malformed-token short-circuit, and null results for expired/reused/unknown/wrong-purpose cases. These are mocked-client unit tests, not a substitute for PostgreSQL-backed lifecycle tests.
2. Add PostgreSQL-backed API integration tests for valid, expired, reused, invalid, and wrong-purpose email-action tokens; verify delivery-failure behavior and registration/resend flows.
3. Implement refresh-token rotation and reuse detection with lifecycle E2E tests.
4. Add SSE streaming/cancellation, then complete production security, privacy, observability, backup/restore, and deployment-readiness review.

## Known gaps / constraints

- Email verification and password recovery API/BFF/UI are implemented. CI Run #116 passed for the implementation commit; the subsequent token-unit-test commit has not yet shown a workflow run/status. Resend requires `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `APP_BASE_URL`; no provider credentials are configured or committed. Login is not yet gated on `email_verified_at`; decide and test enforcement before production.
- Refresh-token rotation/reuse detection is not implemented.
- SSE streaming and cancellation are not implemented.
- Production runtime/security/observability review remains.
- Retention cleanup runs immediately on startup and every six hours by default; override with `RETENTION_CLEANUP_INTERVAL_MS` (minimum 60 seconds).
- Rate-limit buckets are retained for one day after expiry; expired/revoked sessions are retained for at least 30 days.
- Set `RATE_LIMIT_HASH_SECRET` and `SESSION_METADATA_HASH_SECRET` consistently across replicas; documented fallbacks use JWT secret.
- GitHub Runner / Cloudflare Runner integration is deferred; continue using GitHub Actions hosted CI.

## Resume commands

```bash
git checkout feature/phase1-foundation
git pull --ff-only
git status --short --branch
git log -8 --oneline
```

## Relevant files

- `services/api-gateway/src/db.ts`
- `services/api-gateway/src/migration-runner.ts`
- `database/schema/001_initial.sql`
- `database/schema/002_password_hash.sql`
- `database/schema/003_auth_sessions.sql`
- `database/schema/004_rate_limit_buckets.sql`
- `database/schema/005_auth_session_metadata.sql`
- `services/api-gateway/Dockerfile`
- `services/api-gateway/src/auth.ts`
- `services/api-gateway/src/rate-limit.ts`
- `services/api-gateway/src/retention-cleanup.ts`
- `tests/e2e/phase1.test.mjs`
- `tests/browser/session-management.spec.ts`
- `.github/workflows/ci.yml`

## Handoff instruction

Read this file first. Verify branch head and CI status before changing code. Do not duplicate completed Session Management UI/API/BFF work. Continue on `feature/phase1-foundation`; do not merge to `main`, delete/reset database volumes, or deploy production without explicit instruction.
