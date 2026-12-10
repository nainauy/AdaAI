# AdaAI Roadmap

## Phase 1 — Foundation
- [x] Consumer-first product and architecture baseline
- [x] Next.js web shell and same-origin API proxy
- [x] API Gateway and provider-isolated Model Gateway
- [x] Docker Compose and CI typecheck/build
- [x] PostgreSQL baseline schema
- [x] Email/password auth API with bcrypt and JWT
- [x] Conversation/message persistence with owner checks
- [x] Sign-in/sign-up web experience using HttpOnly cookie sessions
- [x] Conversation history and reload from PostgreSQL
- [x] Authenticated chat with automatic user/assistant message persistence
- [x] API unit tests, Phase 1 E2E, and expanded desktop/mobile Playwright browser QA (CI Run #84 green)
- [x] Formal ordered migration runner with SHA-256 checksums, advisory locking, rollback, and focused unit tests
- [x] PostgreSQL 17 integration validation for fresh install and legacy database upgrade (CI Run #47863288796 green)
- [x] Registration/login abuse controls and distributed rate limiting
- [x] Required email verification and password recovery API/BFF/UI; PostgreSQL token lifecycle tests and required-verification E2E + desktop/mobile Playwright passed (CI #139)
- [x] Server-side session lifecycle, single-session revoke, revoke-all, and session management UI
- [x] Transactional email bounded retry (network/429/5xx), permanent 4xx handling, Resend idempotency header, and CI unit + full E2E/browser QA (CI #144)
- [x] Refresh-token rotation and reuse detection, including concurrent reuse revocation, logout after access expiry, and browser single-flight refresh (CI #181 green)
- [x] Streaming responses (SSE), cancellation, disconnect cleanup, and bounded backpressure (CI #191 green)

## Phase 2 — Consumer experience
- [ ] Conversation search and organization
- [ ] Multi-model selection and provider routing
- [x] Privacy workflows: account export/deletion, password reauthentication, cookie clearing, and email-token retention cleanup (CI #209/#210 green)
- [x] Request quotas and prompt/output ceilings; [x] provider token-usage metering (CI #484684); [x] internal versioned model cost estimates (CI #484772); [x] subscription foundations: provider-neutral free-plan entitlements (CI #484841); [ ] paid billing

## Phase 3 — Growth and platform
- [ ] OAuth/OIDC providers
- [ ] Billing, subscriptions and entitlements
- [ ] Moderation, abuse prevention, audit and observability
- [ ] Mobile experience and localization
- [ ] Developer API and enterprise tenant controls



