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
- [ ] Automated unit/integration tests and migration runner for existing volumes
- [ ] Email verification, password recovery and abuse/rate controls
- [ ] Refresh-token lifecycle and session revocation
- [ ] Streaming responses (SSE) and cancellation

## Phase 2 — Consumer experience
- [ ] Conversation search and organization
- [ ] Multi-model selection and provider routing
- [ ] User preferences, memory controls and privacy workflows
- [ ] Usage metering, quotas and subscription foundations

## Phase 3 — Growth and platform
- [ ] OAuth/OIDC providers
- [ ] Billing, subscriptions and entitlements
- [ ] Moderation, abuse prevention, audit and observability
- [ ] Mobile experience and localization
- [ ] Developer API and enterprise tenant controls
