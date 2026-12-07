# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- Latest implementation commit: `62153e156945c0632635c2114129076a99d53ded`
- Last fully green baseline: [Run #49 — passed](https://github.com/nainauy/AdaAI/actions/runs/47795835352)
- Recent failed security runs: [Run #50](https://github.com/nainauy/AdaAI/actions/runs/47795979161), [Run #51](https://github.com/nainauy/AdaAI/actions/runs/47796115496), [Run #52](https://github.com/nainauy/AdaAI/actions/runs/47797523345)
- Status: **FOUNDATION BASELINE GREEN; ORIGIN GUARD FIXED; DISTRIBUTED AUTH RATE LIMIT IMPLEMENTED; RETRY-AFTER BFF HEADER FIX COMMITTED; CI VALIDATION PENDING**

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
- E2E now covers proxy-host-aware same-origin registration, cross-origin rejection, and account login throttling.

## CI status and known failures
- Run #47: baseline passed before the Same-Origin change.
- Run #49: intermediate Origin-helper-only commit passed.
- Run #50 and #51: E2E failed because Origin guard compared browser Origin with internal Docker host `web:3000`; valid registration received HTTP 403. Corrected by using incoming Host and forwarded protocol.
- Run #52: unit tests passed, but TypeScript typecheck found a syntax error in the chat route generic introduced during rate-limit integration. Corrected in commit `ac0783cea1a138a1de5bc4a5f9d483fc84cc1a64`.
- Runs #53 and #54: unit tests, typecheck, build and E2E environment startup passed; E2E failed at the final rate-limit assertion because the Web BFF login route did not forward the upstream `Retry-After` header.
- Root cause: API Gateway correctly returned `Retry-After` on HTTP 429, but `apps/web/src/app/api/v1/auth/login/route.ts` and `register/route.ts` created new NextResponse objects without copying that header.
- Fixed both BFF routes to forward `Retry-After` on non-2xx responses in commit `62153e156945c0632635c2114129076a99d53ded`. Await CI on this commit before claiming E2E passes.
- Do not report corrected Origin E2E or new rate-limit E2E as passed until CI on latest branch head completes successfully.

## Immediate next actions
1. Verify CI on latest branch HEAD `62153e1`; confirm the BFF forwards `Retry-After` and E2E passes.
2. Add scheduled cleanup for expired `rate_limit_buckets` and expired/revoked sessions; current session cleanup is opportunistic only.
3. Add device metadata (user-agent, IP, friendly device label) to session records and UI.
4. Add browser UX tests for desktop/mobile, including session revoke flows.
5. Add password recovery and email verification after abuse controls are stable.
6. Complete production security/observability review.

## Known gaps / constraints
- Rate-limit bucket retention cleanup is not yet scheduled; the table has an expiry index.
- Session rows currently show ID/timestamps; user-agent, IP address and friendly device metadata are not captured.
- Refresh-token lifecycle is not implemented.
- Session cleanup currently occurs opportunistically when sessions are listed.
- Password recovery and email verification are not implemented.
- Browser UX tests and production runtime/security/observability review remain.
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
- `.github/workflows/ci.yml`

## Handoff instruction
Read this file first. Verify the current branch head and CI status before changing code. Session Management UI/API/BFF are already implemented; do not duplicate them. Keep work on `feature/phase1-foundation`; do not merge or deploy without explicit instruction.
