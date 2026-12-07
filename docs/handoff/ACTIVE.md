# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- Latest implementation commit: `a6f9d358716274ff83133d7ee3754368d1e5cf0d`
- CI baseline: [Run #47 — passed](https://github.com/nainauy/AdaAI/actions/runs/47795042538)
- Security CI: [Run #50 — in progress](https://github.com/nainauy/AdaAI/actions/runs/47795979161)
- Status: **FOUNDATION E2E PASSED; SAME-ORIGIN BFF PROTECTION IMPLEMENTED; SECURITY CI PENDING**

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
- Session listing opportunistically prunes rows expired for more than 30 days; scheduled cleanup is still needed.
- Same-Origin guard added at `apps/web/src/lib/security/origin.ts`; cookie-authenticated BFF mutations reject foreign/invalid Origin values.
- Same-Origin guard covers login, registration, logout, session revoke, revoke-all, chat completion, and conversation creation.
- `APP_ORIGIN` supports comma-separated canonical browser origins for production/reverse-proxy deployments. Production rejects mutation requests with no Origin header; development/test permits missing Origin for non-browser tooling.
- E2E tests now assert that foreign-origin registration and chat requests return HTTP 403.

## CI status
- Run #47 on `bd3b174ad82c4434650b69ce7874289a44e0ae06`: passed Compose validation, API unit tests, typecheck, build, isolated Docker startup, and Phase 1 E2E tests.
- Run #50 on `a6f9d358716274ff83133d7ee3754368d1e5cf0d`: API unit tests and TypeScript typecheck passed; build was in progress at last check; Docker E2E still pending.
- Run #49 was triggered by the intermediate helper commit and is not the final security implementation validation.
- Do not report the new Origin-protection E2E tests as passed until Run #50 completes successfully.

## Immediate next actions
1. Recheck Run #50 and inspect logs if build or E2E fails; fix and rerun.
2. Add shared/distributed rate limiting for registration/login. Prefer PostgreSQL atomic upsert or an existing shared store; do not ship process-local in-memory limits as production protection.
3. Add scheduled retention cleanup for expired/revoked sessions.
4. Add device metadata (user-agent, IP, friendly device label) to session records and UI.
5. Add browser UX tests for desktop/mobile, including session revoke flows.
6. Add password recovery and email verification after abuse controls are in place.
7. Complete production security/observability review.

## Known gaps / constraints
- Distributed rate limiting is not implemented.
- Origin protection is applied to browser BFF mutation routes; API Gateway bearer-token endpoints remain independent and do not require browser Origin headers.
- Session rows currently show ID/timestamps; user-agent, IP address and friendly device metadata are not captured.
- Refresh-token lifecycle.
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
- `services/api-gateway/src/db.ts`
- `database/schema/003_auth_sessions.sql`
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
