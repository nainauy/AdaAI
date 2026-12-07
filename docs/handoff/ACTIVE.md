# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- CI Run #75: Ubuntu 24.04 resolved Chromium installation. API/unit/typecheck/build/Phase 1 E2E passed; desktop browser test failed because its Playwright locator incorrectly scoped the Sign out button to the dialog instead of each session row. Mobile browser test passed.
- Latest CI fix: `5f5c1998a958c90ee61d77dd7f8efd64093a68ac` pins GitHub Actions to `ubuntu-24.04` because the prior `ubuntu-latest` resolved to Ubuntu 26.04, unsupported by Playwright 1.56.1 Chromium.
- CI Run #72: Docker Compose, API unit tests, typecheck, build, and Phase 1 E2E all passed; Playwright installation failed before browser tests with `Playwright does not support chromium on ubuntu26.04-x64`. The runner pin is committed; verify the next CI run before considering browser QA passed.
- Latest verified session-lifecycle implementation: `680866a36d09b309b775bf9881768f6995509ad7`.
- Session lifecycle CI verification: [Run #67 — passed](https://github.com/nainauy/AdaAI/actions/runs/47805729563); handoff-only follow-up: [Run #68 — passed](https://github.com/nainauy/AdaAI/actions/runs/47805749304).
- Latest work in progress adds Playwright browser UX coverage on desktop and mobile; commits: `37dbc9b` (pinned Playwright dependency), `4d65fb1` (Playwright config), `87a087b` (session-management browser tests), `e558d4f` (CI browser-test stage), and `.gitignore` update. The browser suite has not yet been verified by CI.
- CI Run #77 (`47808363670`) passed all 13 validation steps, including API unit tests, typecheck, build, Phase 1 E2E, Playwright Chromium installation, and desktop/mobile browser UX tests. [Run #77](https://github.com/nainauy/AdaAI/actions/runs/47808363670).
- Browser test extension committed as `4c757b93f203f97dcce7259d4e87a7e898da73fb`: adds desktop sign-out-all verification and invalid-password error-state coverage. CI for this commit is pending.
- Status: **FOUNDATION API/UNIT/E2E GREEN; SESSION LIFECYCLE GREEN; DESKTOP/MOBILE BROWSER BASELINE GREEN; EXPANDED BROWSER QA PENDING; EMAIL VERIFICATION, PASSWORD RECOVERY, REFRESH-TOKEN ROTATION, AND PRODUCTION SECURITY REVIEW REMAIN OPEN**

## Completed implementation
- Registration, login, chat completion, conversation persistence/history, and account isolation.
- JWTs use UUID `jti`; session ID, user ID, creation and expiry persist in PostgreSQL `auth_sessions`.
- Auth middleware requires a matching, unrevoked, unexpired server-side session.
- Logout revokes the current session; Web logout forwards the HttpOnly cookie token and clears the cookie.
- JWT edge-case tests cover missing/empty bearer, malformed/expired JWT, missing `jti`, revoked session, and active session.
- API session endpoints:
  - `GET /v1/auth/sessions` lists active sessions and marks the current session.
  - `DELETE /v1/auth/sessions/:sessionId` revokes one active session owned by the caller.
  - `POST /v1/auth/sessions/revoke-all` revokes all active sessions, including the current session.
- Web BFF session endpoints and Session Management UI are implemented, including current-device indicator, single-session revoke, revoke-all, and mobile layout.
- Same-Origin guard at `apps/web/src/lib/security/origin.ts` protects login, registration, logout, session revoke, revoke-all, chat completion, and conversation creation.
- Same-Origin guard compares browser Origin to incoming Host and forwarded protocol, not an internal Docker hostname; `APP_ORIGIN` supports comma-separated canonical origins.
- Production rejects cookie-mutation requests without Origin. API Gateway Bearer-token endpoints remain independent and do not require browser Origin.
- Distributed rate limiting is implemented with PostgreSQL atomic `INSERT .. ON CONFLICT`, shared across API replicas:
  - Registration: 10 requests per IP per hour.
  - Login: 30 requests per IP per 15 minutes and 10 attempts per normalized email per 15 minutes.
  - Rejections return HTTP 429 and `Retry-After`.
  - IP/email bucket identifiers are SHA-256 hashed with `RATE_LIMIT_HASH_SECRET` or `JWT_SECRET`; keep the chosen secret identical across replicas.
  - Migration: `database/schema/004_rate_limit_buckets.sql`; compatibility creation is also in `initializeDatabase()`.
- `TRUSTED_PROXY_CIDRS` optionally configures explicit trusted proxy CIDRs so Fastify can resolve client IP correctly. Do not enable blanket `trustProxy=true`; configure only known proxy networks.
- Unit tests for the shared rate-limit decision helper are in `services/api-gateway/test/rate-limit.test.ts`.
- E2E covers proxy-host-aware same-origin registration, cross-origin rejection, account login throttling, and (commit `6d406f6`) session listing, device metadata privacy, single-session revoke, logout, and revoke-all. The lifecycle assertions and corrected account-rate-limit attempt count are implemented. Run #63 exposed an invalid assumption about nullable browser family; fixed in `76f3d0e`. Run #66 then exposed a test sequencing error: after intentionally revoking the original session, later chat/history checks still used that revoked cookie and correctly received 401. Updated those later requests to use the active second-device cookie in `680866a`; verify the new commit's CI.

## CI status and known failures
- Run #47: baseline passed before the Same-Origin change.
- Run #49: intermediate Origin-helper-only commit passed.
- Run #50 and #51: E2E failed because Origin guard compared browser Origin with internal Docker host `web:3000`; valid registration received HTTP 403. Corrected by using incoming Host and forwarded protocol.
- Run #52: unit tests passed, but TypeScript typecheck found a syntax error in the chat route generic introduced during rate-limit integration. Corrected in commit `ac0783cea1a138a1de5bc4a5f9d483fc84cc1a64`.
- Runs #53 and #54: unit tests, typecheck, build and E2E environment startup passed; E2E failed at the final rate-limit assertion because the Web BFF login route did not forward the upstream `Retry-After` header.
- Root cause: API Gateway correctly returned `Retry-After` on HTTP 429, but `apps/web/src/app/api/v1/auth/login/route.ts` and `register/route.ts` created new NextResponse objects without copying that header.
- Fixed both BFF routes to forward `Retry-After` on non-2xx responses in commit `62153e156945c0632635c2114129076a99d53ded`.
- Run #55 (`47799937127`) on that implementation commit passed every step: Compose validation, API Gateway tests, workspace typecheck/build, Phase 1 E2E, and environment cleanup.

## Immediate next actions
1. Verify CI for commit `4c757b9`; inspect logs and fix any selector, browser-install, or runtime failures.
2. If expanded browser QA passes, begin email verification and password recovery design/implementation with token hashing, expiry, single-use semantics, rate limits, and email-provider abstraction.
3. Add a formal migration runner and migration tracking for existing volumes; retain safe startup compatibility behavior during transition.
4. Implement refresh-token rotation/reuse detection, then review cookie/session lifecycle end-to-end.
5. Complete production security, privacy, observability, backup/restore, and deployment-readiness review.

## Known gaps / constraints
- Retention cleanup is implemented in the API Gateway process: immediate run on startup, then every six hours by default; interval can be overridden with `RETENTION_CLEANUP_INTERVAL_MS` (minimum 60 seconds).
- A PostgreSQL transaction-scoped advisory lock ensures only one replica performs cleanup at a time.
- Rate-limit buckets are retained for one day after expiry; expired or revoked sessions are retained for at least 30 days. Active sessions are not deleted.
- Session metadata captures a friendly browser/platform label, device class, browser family, and an HMAC-SHA256 IP hash. Raw User-Agent and raw IP are never persisted or exposed in the sessions API. Set `SESSION_METADATA_HASH_SECRET` consistently across replicas (falls back to `RATE_LIMIT_HASH_SECRET`, then `JWT_SECRET`). Existing sessions use `Unknown device` / `unknown` defaults.
- Refresh-token rotation/reuse detection is not implemented.
- Session cleanup currently occurs opportunistically when sessions are listed.
- Password recovery and email verification are not implemented.
- A formal ordered migration runner with migration-version tracking is not implemented; current schema compatibility changes run during API initialization.
- Browser UX automation in `tests/browser/session-management.spec.ts` uses pinned `@playwright/test` 1.56.1. The initial desktop/mobile suite passed in CI Run #77. Expanded sign-out-all and invalid-password tests are committed and awaiting CI.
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
- `services/api-gateway/test/retention-cleanup.test.ts`
- `services/api-gateway/test/session-metadata.test.ts`
- `services/api-gateway/test/auth.test.ts`
- `services/api-gateway/test/rate-limit.test.ts`
- `services/api-gateway/src/validation.ts`
- `services/api-gateway/src/index.ts`
- `services/api-gateway/src/db.ts`
- `database/schema/003_auth_sessions.sql`
- `database/schema/004_rate_limit_buckets.sql`
- `apps/web/src/lib/security/origin.ts`
- `apps/web/src/app/api/v1/auth/sessions/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/[sessionId]/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/revoke-all/route.ts`
- `apps/web/src/app/api/v1/chat/completions/route.ts`
- `apps/web/src/app/api/v1/conversations/route.ts`
- `tests/e2e/phase1.test.mjs`
- `tests/browser/session-management.spec.ts`
- `playwright.config.ts`
- `.github/workflows/ci.yml`

## Handoff instruction
Read this file first. Verify the current branch head and CI status before changing code. Session Management UI/API/BFF are already implemented; do not duplicate them. Keep work on `feature/phase1-foundation`; do not merge or deploy without explicit instruction.
