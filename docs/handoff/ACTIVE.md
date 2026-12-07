# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07 10:05 UTC
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- CI run: [#47](https://github.com/nainauy/AdaAI/actions/runs/47795042538)
- Status: **PHASE 1 FOUNDATION + SESSION MANAGEMENT IMPLEMENTED; E2E ENVIRONMENT STARTUP IN PROGRESS**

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
- Web BFF session endpoints:
  - `GET /api/v1/auth/sessions`
  - `DELETE /api/v1/auth/sessions/:sessionId`
  - `POST /api/v1/auth/sessions/revoke-all` and clears the HttpOnly browser cookie on success.
- Web UI in `apps/web/src/app/page.tsx` includes a Sessions dialog, current-device indicator, single-session revoke, revoke-all, and mobile layout.
- Session listing opportunistically prunes rows expired for more than 30 days; scheduled cleanup is still needed.

## CI status — run #47
- Docker Compose configuration validation: passed.
- API gateway unit tests: passed.
- Workspace TypeScript typecheck: passed.
- Workspace build: passed.
- Isolated Docker E2E environment startup: in progress at last check.
- Phase 1 E2E tests: not started; do not report E2E as passed until CI completes.
- Previous green baseline: [run #46](https://github.com/nainauy/AdaAI/actions/runs/47783695339).
- Latest observed commit at run start: `bd3b174ad82c4434650b69ce7874289a44e0ae06`.

## Immediate next actions
1. Recheck CI run #47. If Docker startup remains stuck/fails, inspect logs and fix compose health/readiness or startup dependency; rerun CI.
2. Add abuse protection for registration/login. Prefer a shared/distributed limiter suitable for multi-replica deployment; do not ship process-local in-memory limits as production protection.
3. Add CSRF/Origin protections to cookie-authenticated browser BFF mutations (logout, session revoke, chat/conversation mutations as applicable). Keep non-browser API bearer-token use working.
4. Add scheduled retention cleanup for expired/revoked sessions.
5. Add browser UX tests for desktop/mobile, including session revoke flows.
6. Add password recovery and email verification after abuse controls are in place.
7. Complete production security/observability review.

## Known gaps / constraints
- Session rows currently show ID/timestamps; user-agent, IP address and friendly device metadata are not captured.
- Refresh-token lifecycle/device metadata.
- Distributed rate limiting and CSRF/Origin protections.
- Scheduled session cleanup; current cleanup is opportunistic.
- Password recovery and email verification.
- Browser UX tests and production runtime/security/observability review.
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
- `services/api-gateway/test/auth.test.ts`
- `services/api-gateway/src/validation.ts`
- `services/api-gateway/src/index.ts`
- `services/api-gateway/test/validation.test.ts`
- `services/api-gateway/src/db.ts`
- `database/schema/003_auth_sessions.sql`
- `apps/web/src/app/page.tsx`
- `apps/web/src/app/api/v1/auth/sessions/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/[sessionId]/route.ts`
- `apps/web/src/app/api/v1/auth/sessions/revoke-all/route.ts`
- `tests/e2e/phase1.test.mjs`
- `.github/workflows/ci.yml`

## Handoff instruction
Read this file first. Verify the current branch head and CI status before changing code. Session Management UI/API/BFF are already implemented; do not duplicate them. Focus next on E2E CI completion, then distributed abuse controls and CSRF/Origin protections. Keep work on `feature/phase1-foundation`; do not merge or deploy without explicit instruction.
