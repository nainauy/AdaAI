# AdaAI Phase 1 — QA Test Plan

## 1. Current verified checks

The CI workflow currently verifies:

- API Gateway input-validation unit tests.
- TypeScript type checking across the workspace.
- Production builds for workspace packages.
- Docker Compose configuration parsing.

These checks do not prove that the complete application works against a running PostgreSQL instance, browser session, or real model provider.

## 2. Integration test environment

Use an isolated QA environment only. Never point tests at production data or credentials.

Required services:

- Web application.
- API Gateway.
- Model Gateway configured with a QA-only OpenAI-compatible mock provider.
- PostgreSQL initialized from `database/schema`.
- Redis (not yet exercised by the current Phase 1 request path).

Required configuration:

- Unique random `JWT_SECRET`.
- QA-only PostgreSQL password and database.
- Mock provider URL and deterministic mock response.
- No production API keys or personal data.

## 3. End-to-end acceptance scenarios

| ID | Scenario | Expected result |
|---|---|---|
| E2E-01 | Register with valid email/password | Account created; session cookie is HttpOnly |
| E2E-02 | Register with duplicate email | HTTP 409; no duplicate account |
| E2E-03 | Register with invalid input | HTTP 400; no account created |
| E2E-04 | Login with valid credentials | Session established; password is not returned |
| E2E-05 | Login with invalid credentials | HTTP 401; generic error |
| E2E-06 | Refresh page after login | User remains signed in |
| E2E-07 | Call protected endpoint without session | HTTP 401 |
| E2E-08 | Submit a chat prompt | Mock AI response displayed |
| E2E-09 | Verify chat persistence | User and assistant messages saved |
| E2E-10 | Reload conversation history | Saved conversation and messages are restored |
| E2E-11 | User A requests User B conversation | HTTP 404; no message content disclosed |
| E2E-12 | Logout and reuse browser session | Session cookie cleared; protected requests rejected |
| E2E-13 | Provider unavailable or times out | Controlled 502/503 response; no secrets leaked |
| E2E-14 | Oversized or malformed chat payload | HTTP 400/413; service remains healthy |

## 4. Security checks

- Verify password hashes are stored; plaintext passwords never appear in database rows or logs.
- Verify access tokens are only stored in HttpOnly cookies by the web application.
- Verify cookie flags: Secure in production, SameSite=Lax, Path=/.
- Verify user ownership is enforced for conversation reads and writes.
- Verify model-provider credentials are never returned to the browser.
- Verify Model Gateway has no published host port in the default Compose deployment.
- Add rate limiting and Origin/CSRF protections before public production exposure.
- Define token revocation/session invalidation before production use; current JWT logout clears the browser cookie but does not revoke a copied token.

## 5. Performance smoke tests

Run only after the integration suite passes:

- 1, 5, 10 and 25 concurrent authenticated chat requests against the mock provider.
- 1, 10 and 50 concurrent conversation-history reads.
- Record p50/p95/p99 latency, HTTP error rate, API memory and database pool usage.
- Separate application latency from mock-provider latency.
- Do not use a real paid model provider for load testing.

## 6. Exit criteria

Phase 1 integration QA is accepted only when:

1. All E2E-01 through E2E-14 scenarios pass.
2. Cross-user access isolation is proven with two independent accounts.
3. No critical/high security issue remains open.
4. CI runs the integration suite automatically on pushes and pull requests.
5. Test reports include commit SHA, environment, timestamp and pass/fail evidence.

## 7. Known limitations

- The current CI success covers unit tests, typecheck, build and Compose syntax only.
- No live PostgreSQL/API/Model Gateway end-to-end execution has been recorded yet.
- No browser automation run has been recorded yet.
- Redis is provisioned but is not currently used by the Phase 1 API request path.
- JWT logout currently clears the browser cookie; server-side token revocation is not implemented.
