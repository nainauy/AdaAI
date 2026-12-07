# AdaAI — Phase 1 Architecture Baseline

## Selected technical direction

- **Frontend:** Next.js 15, React 19, TypeScript
- **Service runtime:** Node.js 22 + Fastify + TypeScript
- **Repository:** pnpm monorepo; independently built service packages
- **Data:** PostgreSQL as system of record; Redis for cache/session/rate-limit workloads
- **Deployment:** Docker images and Docker Compose locally; portable to cloud container platforms
- **AI:** provider-neutral Model Gateway, beginning with an OpenAI-compatible Chat Completions adapter

## Current deployed process boundaries

```mermaid
flowchart LR
  B[Browser] --> WEB[Next.js Web]
  WEB -->|same-origin API proxy| API[API Gateway]
  API --> MG[Model Gateway]
  MG --> LLM[External LLM Provider]
  API -. future .-> DB[(PostgreSQL)]
  API -. future .-> REDIS[(Redis)]
```

The web, API Gateway and Model Gateway are separate deployable processes. Identity and conversation management are domain boundaries planned for subsequent implementation; they are not represented as completed services yet. PostgreSQL and Redis are provisioned in Compose, while application persistence and cache integration remain pending.

## Service responsibilities

| Component | Current responsibility | Next increment |
|---|---|---|
| Web | Responsive chat UI and server-side same-origin API proxy | Authentication, history, streaming UX |
| API Gateway | Request validation, payload limits, upstream routing and timeout handling | Identity/authorization, quotas, persistence orchestration |
| Model Gateway | Provider credentials, normalized upstream call, provider error forwarding | Provider registry, streaming, usage normalization, retries policy |
| PostgreSQL | Local database runtime and initial schema | Migration runner, repositories, conversation persistence |
| Redis | Local cache runtime | Rate limits, session/cache policy |

## Initial data model

- **users:** id, email/provider_subject, display_name, created_at, updated_at
- **conversations:** id, user_id, title, created_at, updated_at, archived_at
- **messages:** id, conversation_id, role, content, provider, model, token_usage, created_at
- **user_preferences:** user_id, locale, theme, default_model, updated_at

Schema baseline: `database/schema/001_initial.sql`. Apply through a reviewed migration process before using in shared environments.

## API contract

- `GET /health` — service health on each backend process.
- `POST /api/v1/chat/completions` — same-origin web proxy.
- `POST /v1/chat/completions` — API Gateway chat endpoint.
- `POST /internal/chat/completions` — private Model Gateway endpoint; do not expose publicly in production.

Conversation APIs, user preferences and authentication endpoints are future work.

## Security and reliability baseline

- Provider credentials are only read by Model Gateway; never expose them to the browser.
- Validate roles and message sizes at the API Gateway.
- Apply request timeouts and normalized service-unavailable errors.
- Keep the Model Gateway internal to the deployment network in production.
- Add authentication, ownership checks, rate limits, abuse controls and audit policy before public production launch.
- Avoid logging message bodies or secrets; define retention and deletion behavior.

## Deployment posture

Dockerfiles exist for the web app and both backend services. Compose provisions the three application processes plus PostgreSQL and Redis. The same service images can be deployed to a cloud container runtime; production secrets, TLS, network policy, health-based orchestration, backups, observability and scaling policies must be configured per environment.

## Deferred decisions

Identity vendor, ORM/migration runner, streaming transport, provider expansion, billing provider, data residency and production hosting platform remain open for a later technical decision record.
