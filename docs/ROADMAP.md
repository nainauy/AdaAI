# AdaAI — Delivery Roadmap

## Phase 0 — Repository and delivery foundation
- [x] Confirm GitHub repository access and default branch.
- [x] Inspect current repository contents.
- [x] Create isolated implementation branch.
- [x] Select microservice direction and portable Docker deployment.
- [x] Add workspace, Dockerfiles, Compose and CI baseline.

## Phase 1 — Consumer MVP foundation
1. **Application shell** — responsive chat workspace and same-origin API proxy. **Initial implementation committed.**
2. **Service foundation** — independently deployable API Gateway and Model Gateway. **Initial implementation committed.**
3. **Provider integration** — server-side OpenAI-compatible Chat Completions adapter. **Initial implementation committed; provider key required.**
4. **Data foundation** — PostgreSQL schema and Redis runtime. **Infrastructure/schema committed; application persistence pending.**
5. **Identity** — sign-in/sign-out, sessions and protected routes. **Pending.**
6. **Conversation persistence** — create/list/reopen/delete conversations and messages. **Pending.**
7. **Quality and safety** — automated tests, rate limits, safe rendering, privacy controls and streaming. **Pending.**
8. **Release** — CI build validation, cloud deployment, health checks and operational dashboard. **CI baseline committed; deployment pending.**

## Phase 1 acceptance criteria
- User can sign in and access only their own conversations.
- User can create a conversation and exchange multiple turns.
- Conversation history survives refresh and can be reopened.
- Model credentials are never exposed to the browser.
- Provider errors and timeouts show a recoverable user-facing state.
- Main experience is usable at mobile and desktop breakpoints.
- Automated checks run on pull requests.
- Setup and deployment steps are documented.

## Delivery gates

| Gate | Exit condition | Status |
|---|---|---|
| G0 — Technical baseline | Stack, repo and deployment direction recorded | Complete |
| G1 — Shell | Responsive app and initial CI | Initial implementation |
| G2 — Identity & data | Authenticated persistence and ownership tests | Pending |
| G3 — Chat | Multi-turn chat with persistence and streaming | In progress |
| G4 — MVP readiness | Security, reliability, UX and deployment checks | Pending |

## Adjacent workstream: AdaCopilot

AdaCopilot remains a separate developer/IDE integration workstream. It may later consume stable AdaAI platform APIs, skills or MCP interfaces, but Phase 1 must not block consumer MVP delivery on IDE-specific features.

## Release note

The current branch is a development foundation, not a production-ready release. Authentication, persistence, rate limiting, automated tests and production operations remain mandatory before public launch.
