# AdaAI — Delivery Roadmap

## Phase 0 — Repository and delivery foundation
- [x] Confirm GitHub repository access and default branch.
- [x] Inspect current repository contents.
- [x] Create isolated implementation branch.
- [ ] Agree runtime/framework and deployment target.
- [ ] Add contribution guide, environment example and CI checks.

## Phase 1 — Consumer MVP foundation
1. **Application shell**
   - Responsive layout, navigation, landing and workspace states.
2. **Identity**
   - Sign-in/sign-out, session handling and protected routes.
3. **Conversation experience**
   - Start chat, send message, render response, history and resume.
4. **Model gateway**
   - Provider-neutral interface, first provider adapter, timeout/error handling.
5. **Persistence**
   - Users, conversations, messages and preferences.
6. **Quality and safety**
   - Unit/integration tests, rate limiting, safe rendering, privacy controls.
7. **Release**
   - CI, deployment configuration, health checks and operational dashboard.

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

| Gate | Exit condition |
|---|---|
| G0 — Technical baseline | Existing code/toolchain reviewed; stack and hosting decisions recorded |
| G1 — Shell | Responsive app boots locally and CI passes |
| G2 — Identity & data | Authenticated persistence and ownership tests pass |
| G3 — Chat | End-to-end multi-turn chat works through model gateway |
| G4 — MVP readiness | Security, reliability, UX and deployment checks pass |

## Adjacent workstream: AdaCopilot

AdaCopilot remains a separate developer/IDE integration workstream. It may later consume stable AdaAI platform APIs, skills or MCP interfaces, but Phase 1 must not block consumer MVP delivery on IDE-specific features.
