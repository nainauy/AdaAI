# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

## Latest continuation — subscription foundation complete — 2026-12-10

- Starting branch was verified at `55dcf214337a09227990d463e27efe89302809f7`; CI Run #48477953419 passed all validation stages.
- Implementation commit: `483e7bf0c8871b699afd4799e5413c5df2a62ae4` — `feat(subscriptions): add free-plan entitlements`.
- CI Run #48484143095 PASSED against that exact commit: Compose validation, API tests and PostgreSQL migration integration, typecheck, full build, Phase 1 E2E, and desktop/mobile browser tests. Evidence: https://github.com/nainauy/AdaAI/actions/runs/48484143095.
- Migration `010_subscription_foundation.sql` seeds append-only `free` plan version 1, backfills existing accounts, and assigns it to new accounts. Server-side entitlement evaluation fails closed; both JSON and streaming chat require `chat.access`.
- Policy and open decisions: `docs/product/SUBSCRIPTIONS.md`. No paid plan, trial, checkout, invoice, payment provider, or customer charge is enabled. Existing request/prompt/output limits remain service-wide safeguards rather than paid-plan allowances.
- Local API typecheck passed; API tests passed (48 passed, 7 PostgreSQL-dependent tests skipped locally). GitHub CI passed the database and full browser validations. Local whitespace check passed.
- Next roadmap item: implement conversation search and organization. Before paid checkout, decide target markets, paid benefits/limits, currency/tax treatment, cancellation/grace/refund policy, and payment provider.
- No merge to `main` or production deployment.

## Latest continuation — model cost estimates complete — 2026-12-10

- Verified starting branch: `feature/phase1-foundation` at `34bc62aeea7d0782074f0001101919508cb5b145`; it was fetched from GitHub before edits.
- Implementation commit: `a05d77bde7d1b9a63157556b714264add112bb49` — `feat(usage): estimate versioned model costs`.
- CI Run #48477269987 PASSED against that exact commit: Compose validation, API unit tests and PostgreSQL migration integration, typecheck, full build, Phase 1 E2E, and desktop/mobile browser tests. Evidence: https://github.com/nainauy/AdaAI/actions/runs/48477269987.
- Migration `009_model_pricing.sql` adds append-only versioned model rates and internal usage cost estimates; API records cached prompt tokens so estimates can distinguish cached and standard input. Added the sourced USD catalog and estimate limits in `docs/operations/MODEL_PRICING.md`.
- The initial catalog uses OpenAI standard rates for `gpt-4.1-mini` (input $0.40, cached input $0.10, output $1.60 per million tokens), version `openai-standard-2026-12-10-v1`, effective `2026-12-10 00:00 UTC`. Source: https://developers.openai.com/api/docs/models/gpt-4.1-mini (model is marked deprecated on the source page).
- Estimates are internal only and remain separate from usage facts. Unknown provider/model, non-completed usage, or incomplete cached-token details yield no estimate. The values are not a customer invoice or billing schedule.
- Local typecheck, API tests, API build, and Model Gateway build passed earlier in this work. A repeat local run was blocked because pnpm could not create its workspace symlink under Windows permissions; Git whitespace check passed. The complete Linux CI run above passed all checks including the database and browser suites.
- Exact next step: define subscription plan/entitlement rules and billing-provider policy before implementing subscription foundations; preserve the existing request ceilings and keep customer billing separate from internal cost estimates.
- No merge to `main` or production deployment.

## Current verified state — 2026-12-10 10:57 ICT

- Repository: https://github.com/nainauy/AdaAI
- Active branch: `feature/phase1-foundation`
- Latest implementation commit: `6e6261813187f909631f9f20210ba5fadb480462` — `feat(usage): record provider token usage`.
- CI Run #48468436128 PASSED against that exact source commit: migration integration, API tests, typecheck, build, Phase 1 E2E, and desktop/mobile Playwright all passed (https://github.com/nainauy/AdaAI/actions/runs/48468436128).
- Handoff-only commits `05907deff5d1f92e00c424d344673ab155776d22` and `fa9fc6229196a8840445da128a007ecf7970135d` also passed the full CI workflow (#48469125797 and #48469770773).
- Privacy export/deletion implementation was validated by CI #209; the handoff-only commit was validated by CI #210.
- Chat abuse guardrails (per-IP/account request quotas, daily quota, prompt cap, server-side output-token cap) were validated by CI #200.
- SSE streaming/cancellation was validated by CI #191.
- Refresh-token rotation/reuse detection, concurrent refresh handling, logout after access-token expiry, and browser single-flight refresh were validated by CI #181 and subsequent runs recorded below.
- Email delivery retry reliability was validated by CI #144.
- Required email verification and password recovery were validated by CI #139.
- No merge to `main`, no production deployment, and no database-volume reset.

> This header's original timestamp and usage-metering baseline are retained for history. The current branch head and latest verified work are recorded in “Latest continuation” above.

## Completed — Usage metering foundation

Implement auditable per-request usage records before subscription/billing work:
1. Capture provider-reported model, prompt tokens, completion tokens, total tokens, request ID, latency, and outcome for non-streaming and streaming completions.
2. For streaming, request provider usage in the terminal SSE usage chunk; parse it without leaking provider secrets or breaking downstream SSE semantics.
3. Persist usage atomically with completed assistant-message persistence. Do not count aborted/failed generations as completed billable usage; preserve provider-reported partial usage separately only if explicitly modeled.
4. Add user-scoped usage summary API with date range and pagination/aggregation; never expose another user's usage.
5. Add deterministic mock-provider tests for usage present/missing, malformed usage, stream terminal usage, retries/failures, and cross-account isolation.
6. Keep pricing/cost estimates separate from token facts; do not invent provider prices. Cost calculation requires versioned model pricing configuration and explicit currency.
7. Run full CI and update this handoff before starting the next milestone.

Completed in commit `6e6261813187f909631f9f20210ba5fadb480462` and validated by CI Run #48468436128. Migration `008_usage_records.sql` stores provider/model, token facts (nullable when absent or malformed), request ID, latency, and outcome. JSON and SSE completion paths persist completed usage in the same transaction as assistant messages; failed and aborted attempts are audited without completed token totals. Streaming requests terminal provider usage and preserves the provider's SSE usage frame. Authenticated `/v1/usage` supports user-scoped date filtering, bounded pagination, and aggregation through the Web BFF. Tests cover valid/missing/malformed usage, failed and canceled requests, streaming usage, date filters, pagination, and cross-account isolation.

## Verification and next step

- Local: `pnpm typecheck` passed; `pnpm --filter @adaai/api-gateway test` passed (46 passed, 6 PostgreSQL-dependent tests skipped because no local database was available); API and Model Gateway builds passed.
- Local full `pnpm build`: Next.js compiled but failed while copying standalone output because Windows blocked dependency symlink creation. GitHub Actions' Linux build passed on the same source commit.
- GitHub Actions Run #48468436128 passed the full CI workflow, including PostgreSQL 17 migration integration, full build, E2E and desktop/mobile Playwright.
- Known limitations: provider token values remain unknown when the provider omits or malforms usage; no prices, costs, monthly budgets, provider-side spend alerts, or concurrency cap are introduced. Production backup scheduling/restore drill and observability work remain open. No main merge or production deployment was performed.
- Exact next step: define the authoritative versioned model-pricing source and currency before implementing cost accounting; keep those estimates separate from the token facts recorded here. Continue on `feature/phase1-foundation` and verify its head and CI first.

## Latest QA update — 2026-12-08

- Required email-verification policy is validated end-to-end on commit `139c36f556aa3b8977a44a91fcd509fe5c0bc6e6`.
- CI Run #139: PASSED all 16 workflow steps. API unit tests + PostgreSQL migration integration, typecheck, build, Phase 1 E2E, and desktop/mobile Playwright all passed.
- CI Run #140: PASSED documentation handoff update.
- Verified policy: registration does not issue an access token or session cookie; unverified login returns HTTP 403 `EMAIL_VERIFICATION_REQUIRED`; verified login can establish an HttpOnly session through the BFF. E2E test setup verifies test accounts only inside the isolated QA database.
- CI evidence: https://github.com/nainauy/AdaAI/actions/runs/47882573398
- Next: add focused tests for email-delivery failure/retry and resend behavior; then implement refresh-token rotation/reuse detection with lifecycle E2E coverage.
- No merge to `main`, no production deployment, and no database-volume reset.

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

1. Verify CI for latest commit `139c36f556aa3b8977a44a91fcd509fe5c0bc6e6`; confirm API integration, typecheck, build, E2E, desktop and mobile Playwright pass.
2. Confirm registration creates no session, unverified login returns HTTP 403 `EMAIL_VERIFICATION_REQUIRED`, and verified login creates an HttpOnly session cookie through the BFF.
3. Add API-level tests for email delivery failure/retry behavior and ensure unverified password-reset flows cannot grant access.
4. Implement refresh-token rotation and reuse detection with lifecycle E2E tests.
5. Add SSE streaming/cancellation, then complete production security, privacy, observability, backup/restore, and deployment-readiness review.

## Known gaps / constraints

- Email verification and password recovery API/BFF/UI are implemented. Required verification policy is now implemented: registration returns a pending-verification response without an access token; the Web BFF does not set an auth cookie; login checks `users.email_verified_at` after validating credentials and returns HTTP 403 with code `EMAIL_VERIFICATION_REQUIRED` until verified. The UI remains on the auth screen and displays a verification notice. Password reset does not mark an email verified. CI for the policy change and the subsequent E2E rate-limit assertion fix is pending. Resend requires `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `APP_BASE_URL`; no provider credentials are configured or committed.
- PostgreSQL email token lifecycle integration coverage is green on CI #124. Coverage includes hash-only storage, one-time consumption, purpose scoping, expiry/malformed rejection, replacement invalidation, and concurrent consumption with exactly one winner. E2E and browser tests now assert unverified accounts cannot create sessions; test-only setup marks accounts verified directly in the isolated QA database to continue session-management scenarios. CI must pass `JWT_SECRET` and `POSTGRES_PASSWORD` into those test steps because the helpers invoke Docker Compose themselves.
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


## Email delivery reliability — 2026-12-08

- Implemented bounded exponential-backoff retry in `services/api-gateway/src/email-delivery.ts` (default: 2 retries; max configurable 0–5; base delay 250ms).
- Retries network failures, HTTP 429, and HTTP 5xx only; permanent 4xx responses fail immediately.
- Reuses one `Idempotency-Key` across attempts to reduce duplicate sends if the provider accepted a request but the response was lost.
- Added tests for transient 503 recovery, stable idempotency key, permanent 400 no-retry, retry exhaustion, and 429 recovery.
- Commits: implementation `e042e2ec2900ac83bdff358a75d216edfd643050`; tests `b100972611626761abf6038cc8946da51d4959b5`.
- CI run #143 was still running when this handoff was updated and was triggered for implementation commit only. Confirm a CI run against the current branch HEAD (including the test commit) before marking this item complete.
- Next: verify Resend idempotency behavior and run full CI against current HEAD; then continue refresh-token rotation/reuse detection.

- No merge to `main`, no production deployment, and no database-volume reset.

## QA correction — Email delivery reliability verified — 2026-12-08

- Supersedes the earlier pending-QA note in this file: CI Run #144 PASSED against test commit `b100972611626761abf6038cc8946da51d4959b5`, which includes implementation commit `e042e2ec2900ac83bdff358a75d216edfd643050`.
- All 20 workflow steps passed: API unit tests + PostgreSQL migration integration, Compose validation, typecheck, build, Phase 1 E2E, and Desktop/Mobile Playwright browser QA.
- CI Run #145 also PASSED the handoff documentation update. Evidence: https://github.com/nainauy/AdaAI/actions/runs/47958185913 and https://github.com/nainauy/AdaAI/actions/runs/47958223656.
- Resend's official API supports `Idempotency-Key` on `POST /emails`; the same key and same payload are deduplicated for 24 hours. The adapter reuses the key within its bounded retry loop. Note: a new invocation generates a new UUID, so this is retry-loop idempotency, not durable deduplication across separate application requests. For cross-request deduplication, persist an event/request ID and derive the key from it.
- Current branch HEAD at this QA check: `b8b55239da03da1762df8d56a7ef0078237ee326`.
- Next authentication milestone remains refresh-token rotation and reuse detection with lifecycle E2E coverage.
- No merge to `main`, no production deployment, and no database-volume reset.


## Refresh-token rotation — implementation in progress — 2026-12-08

- Added ordered migration `007_auth_refresh_tokens.sql`: hash-only token storage, session/user binding, family ID, 30-day rolling token expiry capped by a 90-day family expiry, replacement and revocation timestamps.
- Added `services/api-gateway/src/refresh-tokens.ts`: cryptographically random opaque refresh tokens, SHA-256 storage, row-locked rotation, family-wide revocation when a replaced token is replayed, and family revocation on logout.
- Access JWT lifetime is now 15 minutes by default (`JWT_ACCESS_EXPIRES_IN` override); the server-side auth session lifetime is 90 days. Refresh rotation keeps the same session ID so existing access-token session checks continue to work.
- API login issues access + refresh tokens; `POST /v1/auth/refresh` rotates the refresh token and issues a new access token; logout can revoke by refresh token even when the access token has expired.
- Web BFF now sets HttpOnly access and refresh cookies, provides same-origin `POST /api/v1/auth/refresh`, and clears both cookies on logout / refresh rejection.
- Added Phase 1 E2E assertions for successful rotation, old-token replay rejection, and family/session revocation. Updated migration integration assertions for the new table.
- CI #148–#154 initially failed because the existing migration integration test hard-coded the previous six-migration ledger; this was a test expectation issue, not a runtime migration failure. Updated expected ordered ledger to include `007_auth_refresh_tokens.sql`.
- Latest CI runs #157–#161 were still running at handoff update. Do not mark this milestone QA-complete until a CI run against current branch HEAD passes all API/PostgreSQL tests, typecheck, build, E2E, and Desktop/Mobile Playwright.
- Important follow-up: verify browser/client refresh orchestration is wired so expired 15-minute access cookies are refreshed transparently; test concurrent refresh behavior and logout after access-token expiry. Strict reuse detection intentionally revokes the session family if a replaced token is replayed.
- No merge to `main`, no production deployment, and no database-volume reset.


### Refresh orchestration follow-up — 2026-12-08

- Completed browser-side refresh orchestration in `apps/web/src/app/page.tsx`: protected requests receiving 401 call the same-origin refresh BFF once, then retry the original request.
- Added module-level single-flight promise so concurrent protected requests share one refresh operation rather than replaying the same refresh token concurrently.
- Logout BFF now submits the HttpOnly refresh cookie to API Gateway; the API revokes the refresh family and server-side session even if the access JWT has expired.
- The migration integration test now expects all seven ordered migrations, including `007_auth_refresh_tokens.sql`, and verifies the new `auth_refresh_tokens` table.
- CI #165 is validating the updated migration assertions plus all source changes through commit `2a33f20427dbdc20817cd8d054a0066700ce6fa4`. API/PostgreSQL tests and typecheck passed; Build was running at the time of this update. E2E and browser tests remain pending.

## Concurrent refresh-token QA — 2026-12-08

- Added Phase 1 E2E coverage for two simultaneous refresh requests using the same refresh cookie.
- Expected strict-reuse policy: exactly one request rotates successfully (HTTP 200); the competing request is rejected with HTTP 401 `REFRESH_TOKEN_REUSE_DETECTED`; replay detection revokes the token family/session, so the token returned to the first request must no longer authenticate.
- Test commit: `bb58f5c34124661f681ec3b08511f4e8dd280627`.
- CI Run #167 is queued for this exact source/test commit: https://github.com/nainauy/AdaAI/actions/runs/47970298195. Do not mark concurrent-refresh QA complete until the full workflow passes API/PostgreSQL integration, typecheck, build, Phase 1 E2E, and Desktop/Mobile Playwright.
- Previous full source validation: CI #165 passed all 20 workflow steps for refresh orchestration commit `2a33f20427dbdc20817cd8d054a0066700ce6fa4`; CI #166 passed all 20 steps for the subsequent handoff-only commit.
- Next after #167: review any race-condition findings; add logout-after-access-expiry coverage and browser-level single-flight refresh verification; then proceed to SSE streaming/cancellation.
- No merge to `main`, no production deployment, and no database-volume reset.


## Refresh-token concurrent QA follow-up — 2026-12-08

- CI Run #167 on source/test commit `bb58f5c34124661f681ec3b08511f4e8dd280627`: API/PostgreSQL integration, typecheck, build, and Phase 1 E2E passed. Desktop/Mobile Playwright had one failure in the existing authentication browser test: shared runner IP exhausted the login IP rate-limit bucket, so the UI correctly showed HTTP 429 instead of the test's expected invalid-password / unverified-account message. This is test-environment contention, not a refresh-token assertion failure.
- The new refresh-token lifecycle assertions and strict concurrent reuse assertions both passed in Phase 1 E2E on #167.
- Fix: production default login IP limit remains 30 requests / 15 minutes; API now accepts `LOGIN_IP_RATE_LIMIT_MAX_HITS` with a floor of 30. QA-only Compose override sets it to 500 so browser scenarios sharing one hosted-runner IP do not consume one another's IP bucket. Account-level login limit remains 10 / 15 minutes and unchanged.
- Fix commits: API configuration `4e97f9549e4a91739cc8bfd36b366f6b7582b02e`; QA Compose override `3ee500735fa7b7bd54d1bf952b9e573bd9c3ae2e`.
- CI Runs #169 and #170 are validating the fix commits; do not mark refresh-token milestone QA-complete until at least the latest run validates all API/PostgreSQL tests, typecheck, build, E2E, and Desktop/Mobile Playwright.
- No merge to `main`, no production deployment, and no database-volume reset.


## Refresh-token rotation QA completed — 2026-12-09

- CI Run #170 PASSED against QA rate-limit isolation commit `3ee500735fa7b7bd54d1bf952b9e573bd9c3ae2e`: https://github.com/nainauy/AdaAI/actions/runs/47996240771
- All 20 workflow steps completed successfully: Docker Compose validation, API unit + PostgreSQL migration integration tests, typecheck, build, Phase 1 E2E, and Desktop/Mobile Playwright browser QA.
- This validates the refresh-token rotation/reuse-detection changes, concurrent refresh strict-reuse behavior, 15-minute access-token default, BFF refresh cookies, and single-flight browser refresh orchestration together with the QA-only login IP limit override.
- QA override: `LOGIN_IP_RATE_LIMIT_MAX_HITS=500` is scoped to `docker-compose.qa.yml`; production default remains 30 and account-level limit remains unchanged.
- Refresh-token security milestone is QA-complete. Do not change production rate-limit defaults based on this QA override.
- Next: add explicit E2E coverage for logout after access-token expiry and browser-level single-flight refresh verification if not already covered; inspect refresh cookie attributes/CSRF boundaries and session-family revocation behavior. Then proceed to SSE streaming/cancellation with disconnect cleanup and bounded backpressure tests.
- No merge to `main`, no production deployment, and no database-volume reset.


## Logout after access-token expiry — test added, QA pending — 2026-12-09

- Added an E2E scenario on commit `d2991a1dd82fe754843241345d3a9904f67e69aa`: login, retain the refresh cookie, call the Web BFF logout with an expired/invalid access cookie, assert both browser cookies are cleared, then assert the old refresh token cannot be used.
- This specifically validates logout's refresh-token path independently of a valid 15-minute access JWT.
- CI has not yet reported a run for this commit. Do not mark this test or milestone complete until the full CI workflow passes API/PostgreSQL integration, typecheck, build, Phase 1 E2E, and Desktop/Mobile Playwright.
- Next browser QA gap: exercise concurrent protected requests after access-token expiry and verify the Web client makes one refresh request (single-flight) and retries each protected request safely. Avoid adding tests that require exposing HttpOnly cookies to page JavaScript; use Playwright context cookie inspection or route instrumentation.
- Continue on `feature/phase1-foundation`; no merge to `main`, no production deployment, and no database-volume reset.


## Browser single-flight refresh QA — 2026-12-09

- Added `tests/browser/refresh-single-flight.spec.ts` to exercise two concurrent protected browser actions after replacing the access cookie with an expired test value.
- The test instruments the same-origin refresh endpoint and asserts that both actions complete while exactly one refresh request is sent; it also checks the session dialog and restored conversation messages.
- Test commit: `f473f78a25c8d804955db61dec5cdaeaac37e5c7`.
- QA is pending. Confirm the full CI workflow passes API/PostgreSQL integration, typecheck, build, Phase 1 E2E, and Desktop/Mobile Playwright before marking this coverage complete.
- No merge to `main`, no production deployment, and no database-volume reset.


## Logout expiry and browser single-flight QA completed — 2026-12-09

- CI Run #181 PASSED on commit `81bf7a0e64cc058cc69d7164d9829446798423c5`: https://github.com/nainauy/AdaAI/actions/runs/48222451029
- All 20 validation steps passed, including API + PostgreSQL migration tests, typecheck, build, Phase 1 E2E, and desktop/mobile Playwright.
- The logout-after-access-expiry scenario and browser concurrent protected-request single-flight scenario passed.
- Browser QA showed registration IP rate limiting shared the runner bucket with Phase 1 E2E. Added a configurable registration IP cap with production default 10; CI keeps that default during Phase 1 E2E and raises it to 500 only when recreating api-gateway immediately before browser QA. Login IP QA override remains scoped to the QA compose file; account limits and production defaults are unchanged.
- Test adjustment: the history action is invoked as a DOM event while the Sessions dialog is open, so both protected requests are initiated concurrently even though the dialog overlay covers the history control.
- Latest validated source commit: `81bf7a0e64cc058cc69d7164d9829446798423c5` on `feature/phase1-foundation`.
- Next: inspect refresh cookie attributes and CSRF boundaries, then start SSE streaming with cancellation, disconnect cleanup, and bounded backpressure tests.
- No merge to `main`, no production deployment, and no database-volume reset.


## SSE streaming and cancellation QA completed — 2026-12-09

- CI Run #191 PASSED on source/test commit `9208b76460e68d7606e28547af59c30feed48bc1`: https://github.com/nainauy/AdaAI/actions/runs/48224682526
- All validation stages passed: API unit + PostgreSQL migration integration, typecheck, build, Phase 1 E2E, and desktop/mobile Playwright browser QA.
- Added authenticated streaming through Model Gateway, API Gateway, Web BFF, and browser UI. The UI renders deltas incrementally and supports cancellation; completed assistant messages are persisted before the terminal completion event is sent.
- Client disconnects abort upstream model requests. Both gateway layers read incrementally and wait for downstream drain before reading more, bounding in-flight stream buffering.
- E2E coverage verifies incremental SSE chunks, conversation persistence after completion, and that cancelling a partial stream does not persist an incomplete assistant response.
- Cookie attributes and Same-Origin/CSRF boundaries were reviewed before SSE work; no gap was found in the reviewed handlers. Existing cross-origin mutation E2E coverage remains in place.
- Next: production security/privacy/observability and backup/restore readiness review; assess provider limits and stream timeout behavior. No merge to `main`, no production deployment, and no database-volume reset.


## Production readiness review — static assessment — 2026-12-09

Scope: reviewed the latest `feature/phase1-foundation` HEAD (`328fc47dd5c273429845df59119659771af1c400`), Compose and container builds, API/Web/Model Gateway auth and chat paths, migration/retention code, schemas, CI, and project documentation. This is a code/configuration review; no production environment, infrastructure, provider account, or live backup was available to inspect.

### Findings — do not launch publicly until addressed

1. **Provider cost and abuse controls:** authentication endpoints have distributed rate limits, but chat completions have no per-user/IP quota, concurrency cap, or token/cost budget. An authenticated account can repeatedly trigger provider spend. Add usage accounting, limits, and alertable thresholds before public exposure.
2. **Privacy lifecycle:** there is no user/account deletion workflow or conversation/message retention policy. Current scheduled cleanup covers expired rate-limit buckets and old auth sessions only; consumed/expired `email_action_tokens` are not cleaned up. Define user-visible export/deletion, retention windows, and cleanup for prompts, messages, email tokens, refresh/session metadata, and backups.
3. **Backup and recovery:** no backup automation, encryption/retention configuration, restore runbook, or restore-drill evidence is present in the repository. Establish managed PostgreSQL backups and validate recovery against an agreed RPO/RTO before production data is stored.
4. **Production edge/security configuration:** Compose is a development stack: Web and API ports are published without a loopback bind, there is no TLS/reverse-proxy deployment configuration or centrally applied CSP/HSTS/frame/referrer headers, and no managed-secret deployment instructions. Use a production edge that terminates TLS, restricts direct API access, configures trusted proxy CIDRs, sets security headers, and injects unique secrets.
5. **Operations visibility:** gateways use structured application logs and there is an API/database health route, but no metrics, traces, dashboards, alert rules, or provider/dependency readiness checks are defined. Model Gateway `/health` is static; it does not verify provider configuration or reachability. Define SLOs and alerts for failures, latency, saturation, spend, and database health.
6. **Build/release controls:** CI installs with `--no-frozen-lockfile` and does not publish an immutable deploy artifact or run an explicit dependency/security scan. Lock and audit dependencies, build once, and promote the same image by digest through environments.

### Controls confirmed in reviewed code

- Access/refresh tokens are HttpOnly cookies; Secure is enabled in production, SameSite is Lax for access and Strict for refresh, and the refresh cookie is path-scoped.
- Cookie-authenticated BFF mutations enforce same-origin requests in production; cross-origin E2E coverage exists.
- Access tokens are short-lived and backed by revocable database sessions; refresh tokens are hashed, rotated, and family-revoked on reuse.
- Authentication endpoints use PostgreSQL-backed rate limits; registration/login IP limits retain production defaults separate from QA overrides.
- Conversation reads are owner-scoped; chat input/body sizes are bounded; provider keys remain in Model Gateway; stream cancellation and downstream-drain backpressure are implemented and covered by CI.
- Migration runner serializes schema changes and rejects edits to previously applied migrations.

**Assessment:** strong Phase 1 foundation, not production-ready yet. No confirmed cross-account read path or cookie-CSRF bypass was found in this static review. Prioritize chat spend controls, privacy/deletion and retention, backup/restore, then production edge and observability. No production deployment, main merge, or database-volume reset was performed.


## Chat usage guardrails — QA completed — 2026-12-09

- Added PostgreSQL-backed fixed-window quotas shared by JSON and SSE chat endpoints: per IP 60 requests/15 minutes, per account 20 requests/15 minutes, and per account 100 requests/24 hours by default. Exhaustion returns HTTP 429 with Retry-After.
- Limits are configurable with `CHAT_IP_RATE_LIMIT_MAX_HITS`, `CHAT_USER_RATE_LIMIT_MAX_HITS`, and `CHAT_USER_DAILY_RATE_LIMIT_MAX_HITS`; values are bounded in the API. The bucket keys are hashed using the configured rate-limit secret.
- Capped combined prompt text at 50,000 characters (while retaining the existing per-message bound) and set a server-side provider output limit of 2,048 tokens by default, configurable up to 8,192 with `MODEL_MAX_OUTPUT_TOKENS`. Clients cannot override the output limit.
- Added validation coverage for the aggregate prompt cap. Configuration is documented in `.env.example` and passed through Compose.
- Commits: API quotas `0e4b853802a6305b355c840eb69328c22f4c478e`; prompt cap `ac21adbfc4cc3d99af94211dfd178fb2d4fd1139`; model output cap `6090f059e210c8ea23e0caeefedbbd8090690179`; Compose settings `189fe02fcb0c133c47d9e500618116d8fc700683`; env docs `ea71e956a3f96ae5cc05c0eeb725e3ca30d660f9`; prompt-cap test `528a83b6e42c8fd4bb73e15c1c5bc1176a028cbf`.
- These request ceilings reduce abuse and bound output, but do not meter actual token usage or guarantee a monthly dollar budget. They also do not cap simultaneous in-flight requests. Configure provider-side spend alerts/limits and add usage accounting/concurrency control before public launch.
- This partially supersedes finding 1 in the static production-readiness review: request quotas and per-call output limits now exist; exact spend accounting, provider-side budget configuration, and concurrency limits remain open.
- CI Run #200 PASSED against source/test commit `528a83b6e42c8fd4bb73e15c1c5bc1176a028cbf`: https://github.com/nainauy/AdaAI/actions/runs/48227796510. All validation stages passed: API + PostgreSQL integration, typecheck, build, Phase 1 E2E, and desktop/mobile Playwright. The handoff-only update is being validated separately.
- No merge to `main`, no production deployment, and no database-volume reset.


## Privacy controls — QA completed — 2026-12-09

- Added authenticated `GET /api/v1/account/export`: downloads JSON with profile, preferences, conversations/messages, and session metadata. Responses are marked private/no-store and use a fixed attachment filename.
- Added self-service account deletion through `DELETE /api/v1/account`, requiring the current password and same-origin BFF request. On success the user row is deleted; PostgreSQL cascades remove conversations/messages, preferences, email action tokens, sessions, and refresh tokens. The BFF clears both auth cookies. Only password-authenticated accounts can use this flow; other auth providers need a provider-specific reauthentication method.
- Added a data controls panel to the signed-in UI with export and deletion actions. The confirmation requires the current password and explains that deletion cannot be undone.
- Retention cleanup now removes consumed or expired `email_action_tokens` after 30 days; tests cover cleanup and rollback behavior. Conversation/message content remains until the account owner deletes the account; no automatic content-retention period was invented.
- Added E2E coverage for export content, no-store headers, rejection of a wrong deletion password, successful deletion, cookie clearing, invalidated session, and inability to log in again.
- Privacy lifecycle finding in the static production review is partially addressed. The process does not purge data from provider-side backups; backup retention, deletion propagation, and account deletion support for federated providers remain open before production.
- Source/test commit: `3cc61da2e085e366f29959e3b7ffa13dbd7a1f2a`. CI Run #209 PASSED: https://github.com/nainauy/AdaAI/actions/runs/48232084469. API/PostgreSQL integration, typecheck, build, Phase 1 E2E (including export/delete), and desktop/mobile Playwright all passed. The handoff-only update is being validated separately.
- No merge to `main`, no production deployment, and no database-volume reset.


## Backup/restore tooling and runbook — implementation added, production setup pending — 2026-12-09

- Added `scripts/db/backup-postgres.sh`: manually streams a PostgreSQL custom-format dump through `age`, writes only encrypted output plus SHA-256 checksum, applies restrictive file permissions, and stores local outputs under Git-ignored `.backups/` by default.
- Added `scripts/db/verify-backup.sh`: checksum-verifies and decrypts a trusted archive into a network-isolated throwaway PostgreSQL 17 container backed by tmpfs, restores it with `pg_restore`, checks the migration ledger and core tables, then removes the temporary container. This script has not been run.
- Added `docs/operations/BACKUP_RESTORE.md` with key handling, local Compose examples, production managed PostgreSQL/PITR checklist, restore procedure, and deletion-vs-backup retention guidance. Suggested RPO/RTO and retention values are explicitly proposals awaiting owner approval.
- No database dump was created, no production/QA database was accessed, and no database volume was mounted or reset.
- Production backup scheduling, managed-provider selection, off-site retention, alerts, key custody, and a witnessed restore drill remain unconfigured. A manual `pg_dump` helper is not a production backup service.
- This tooling/runbook is documentation and shell-script-only; CI does not execute either script. Review the scripts in a disposable test environment before relying on them operationally.
- CI for the documentation commit is pending. No merge to `main` or production deployment.



