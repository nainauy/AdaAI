# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07
- Repository: https://github.com/nainauy/AdaAI
- Active branch: `feature/phase1-foundation`
- Latest commit: `d77549320ec0502642d6ee2d0576087b154d7968` — `test(auth): target the login error alert precisely`
- Latest CI: [Run #84 — PASSED](https://github.com/nainauy/AdaAI/actions/runs/47813894361)
- CI Run #84 completed all 13 validation steps successfully: Docker Compose validation, API unit tests, typecheck, build, isolated E2E, Phase 1 E2E, Playwright Chromium setup, desktop/mobile browser UX tests, and environment cleanup.
- Expanded browser QA is now green: desktop session listing/revoke-one, mobile session manager layout, desktop sign-out-all, and invalid-password safe-error/no-session checks.
- Root cause of the previous invalid-password browser failure was an overly broad `getByRole("alert")` selector that also matched the Next.js route announcer. Test now targets `p[role="alert"].error` specifically. No authentication behavior change was needed for this test issue.
- Previous auth behavior fix: commit `6913f9498104dab050459a8add8adda5243fb7ff` returns the UI to Login mode after sign-out and sign-out-all.
- Status: **FOUNDATION API/UNIT/E2E GREEN; EXPANDED DESKTOP/MOBILE BROWSER QA GREEN. PHASE 1 REMAINING: FORMAL MIGRATION RUNNER, EMAIL VERIFICATION, PASSWORD RECOVERY, REFRESH-TOKEN ROTATION/REUSE DETECTION, STREAMING/CANCELLATION, PRODUCTION SECURITY REVIEW.**

## Completed implementation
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
1. Treat Run #84 as the verified green baseline; preserve the current branch and do not merge/deploy.
2. Implement a formal ordered database migration runner with migration-version tracking, including safe handling of existing database volumes.
3. Design and implement email verification and password recovery with hashed, expiring, single-use tokens, rate limits, and an email-provider abstraction.
4. Implement refresh-token rotation and reuse detection; add end-to-end lifecycle tests.
5. Add SSE streaming/cancellation, then complete production security, privacy, observability, backup/restore, and deployment-readiness review.

## Known gaps / constraints
- Retention cleanup runs immediately on startup and every six hours by default; override with `RETENTION_CLEANUP_INTERVAL_MS` (minimum 60 seconds).
- Rate-limit buckets are retained for one day after expiry; expired/revoked sessions are retained for at least 30 days.
- Set `RATE_LIMIT_HASH_SECRET` and `SESSION_METADATA_HASH_SECRET` consistently across replicas; documented fallbacks use JWT secret.
- Refresh-token rotation/reuse detection is not implemented.
- Password recovery and email verification are not implemented.
- Formal ordered migration runner and migration-version tracking are not implemented; schema compatibility changes currently run during API initialization.
- Streaming responses (SSE) and cancellation are not implemented.
- Production runtime/security/observability review remains.
- GitHub Runner / Cloudflare Runner integration is deferred; continue using GitHub Actions hosted CI.
- Do not merge to main or deploy production without explicit instruction.

## Resume commands
```bash
git checkout feature/phase1-foundation
git pull --ff-only
git status --short --branch
git log -8 --oneline
```

## Relevant files
- `services/api-gateway/src/auth.ts`
- `services/api-gateway/src/rate-limit.ts`
- `services/api-gateway/src/retention-cleanup.ts`
- `services/api-gateway/src/session-metadata.ts`
- `services/api-gateway/src/db.ts`
- `database/schema/003_auth_sessions.sql`
- `database/schema/004_rate_limit_buckets.sql`
- `apps/web/src/lib/security/origin.ts`
- `apps/web/src/app/api/v1/auth/sessions/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/[sessionId]/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/revoke-all/route.ts`
- `tests/e2e/phase1.test.mjs`
- `tests/browser/session-management.spec.ts`
- `playwright.config.ts`
- `.github/workflows/ci.yml`

## Handoff instruction
Read this file first. Verify branch head and CI status before changing code. Session Management UI/API/BFF and expanded browser QA are complete; do not duplicate them. Continue on `feature/phase1-foundation`; do not merge or deploy without explicit instruction.
