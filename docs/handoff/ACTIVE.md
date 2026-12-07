# AdaAI — Active Handoff

> Single source of truth for the next developer/IDE/AI. Read this file before changing code.

- Updated: 2026-12-07 09:05 UTC
- Repository: https://github.com/nainauy/AdaAI
- Branch: `feature/phase1-foundation`
- Latest implementation commit: `079561350f60cb42c0b0d83eabfadeddde9a5f56`
- Previous Docker fix commit: `0dfd51d2a8dfa2935b603b4119042da057ed28b3`
- Status: **IN PROGRESS — awaiting CI verification of Web bind fix and readiness checks**

## Current work item
Stabilize Phase 1 Docker E2E pipeline, then continue authentication/session hardening.

## Completed implementation
- QA plan: `docs/QA_TEST_PLAN.md`
- Node mock OpenAI-compatible provider: `tests/e2e/mock-provider.mjs`
- Isolated QA Compose override: `docker-compose.qa.yml`
- Phase 1 E2E suite: `tests/e2e/phase1.test.mjs`
- CI workflow validates Compose, runs API tests/typecheck/build, starts isolated services, runs E2E, collects logs on failure, and tears down.
- Handoff standard: `docs/HANDOFF.md`
- Reusable template: `docs/HANDOFF_TEMPLATE.md`

## Root cause found from CI run 47782147220
- API health check returned HTTP 200, but first registration request to `127.0.0.1:3000` failed with `TypeError: fetch failed`.
- Docker logs showed Next standalone server announcing Local/Network URL with container hostname.
- Root cause: standalone `server.js` uses `HOSTNAME` as its bind address; container runtime sets HOSTNAME to its container ID, making it unreachable via published localhost port.
- Fix committed: `apps/web/Dockerfile` now sets `ENV HOSTNAME=0.0.0.0`.
- E2E readiness now waits for both API health endpoint and actual Web root endpoint, with bounded retries and diagnostic timeout messages.

## Changes in latest commits
- `0dfd51d2a8dfa2935b603b4119042da057ed28b3`: set Next standalone bind host to 0.0.0.0.
- `079561350f60cb42c0b0d83eabfadeddde9a5f56`: wait for API and Web readiness before tests; improve timeout diagnostics; increase test timeout.

## Verification evidence
Previous CI run: https://github.com/nainauy/AdaAI/actions/runs/47782147220
- Compose config: passed
- API unit tests: passed (6/6)
- Typecheck: passed
- Production build: passed
- Docker image build/start: passed
- E2E: failed before fix due to Web listener binding issue.
- No post-fix CI result verified yet. Do not claim E2E passed until the new run is green.

## Immediate next actions
1. Inspect the new GitHub Actions run for commit `079561350f60cb42c0b0d83eabfadeddde9a5f56` and latest handoff commit.
2. Confirm Docker logs show Web listening on `0.0.0.0:3000` and both readiness probes pass.
3. If E2E fails, inspect exact failure and container logs; fix root cause, commit, and update this handoff.
4. If E2E passes, add focused auth/session tests for logout invalidation, then design server-side JWT revocation before implementing it.

## Known gaps after E2E
- Server-side JWT revocation/session invalidation.
- Refresh-token lifecycle.
- Password recovery and email verification.
- Rate limiting and CSRF/Origin protections.
- Browser UX tests for desktop/mobile.
- Production runtime/security/observability review.

## Resume commands
```bash
git checkout feature/phase1-foundation
git pull --ff-only
git status --short --branch
git log -5 --oneline
```

Relevant files:
- `apps/web/Dockerfile`
- `tests/e2e/phase1.test.mjs`
- `docker-compose.yml`
- `docker-compose.qa.yml`
- `.github/workflows/ci.yml`
- `services/api-gateway`
- `apps/web`

## Handoff instruction
Continue by checking GitHub Actions for the latest commit. Do not repeat the previous diagnosis: the standalone bind host has been corrected. Verify both API and Web readiness and inspect E2E output. If green, move to logout/session revocation test design. Keep this file current and do not merge or deploy.
