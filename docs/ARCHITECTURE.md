# AdaAI — Phase 1 Architecture Baseline

## Architecture goals

Build a small, secure foundation that can evolve into a multi-provider consumer AI platform. Prefer clear module boundaries and a deployable MVP over premature microservices.

## Logical components

```mermaid
flowchart LR
  U[Web / Mobile Browser] --> UI[AdaAI Web Experience]
  UI --> API[Application API]
  API --> AUTH[Identity & Session]
  API --> CHAT[Conversation Service]
  CHAT --> DB[(Application Database)]
  CHAT --> ORCH[Model Gateway]
  ORCH --> P[Provider Adapters]
  P --> LLM[External LLM Providers]
  API --> OBS[Logs / Metrics / Traces]
```

## Component responsibilities

| Component | Responsibility |
|---|---|
| Web experience | Responsive UI, chat interaction, conversation navigation |
| Application API | Authorization, validation, rate limits and orchestration |
| Identity | Sign-in, session lifecycle and user ownership |
| Conversation service | Conversation/message lifecycle and persistence |
| Model gateway | Provider-neutral request/response contract, timeouts and error normalization |
| Provider adapters | Provider-specific API calls; credentials only on the server |
| Database | Users, conversations, messages and user preferences |
| Observability | Operational metrics, structured logs and request correlation |

## Suggested initial data model

- **users:** id, email/provider_subject, display_name, created_at, updated_at
- **conversations:** id, user_id, title, created_at, updated_at, archived_at
- **messages:** id, conversation_id, role, content, provider, model, status, token_usage, created_at
- **user_preferences:** user_id, locale, theme, default_model, updated_at

Use UUID identifiers, UTC timestamps, foreign keys and indexes on ownership and chronological access. Avoid storing provider secrets or unnecessary sensitive data in these tables.

## API contract direction

- `POST /api/chat/completions` — submit a user turn and receive/stream the assistant response.
- `GET /api/conversations` — list the signed-in user's conversations.
- `GET /api/conversations/:id` — retrieve a conversation owned by the user.
- `DELETE /api/conversations/:id` — delete a conversation and its messages.
- `GET/PATCH /api/preferences` — read or update user preferences.

All conversation endpoints must enforce ownership on the server. Validate payload sizes and apply per-user/IP rate limits.

## Model gateway contract

The UI must not call model vendors directly. The gateway should accept a normalized request (messages, model preference, generation options) and return normalized response events. Provider adapters handle vendor-specific schemas, retries, timeouts and usage metadata.

Do not silently retry non-idempotent operations. Never log API keys. Treat model output and retrieved content as untrusted input.

## Security and reliability baseline

- Store secrets in environment/secret management, never in source control or browser bundles.
- Enforce authentication and authorization server-side.
- Use HTTPS in deployed environments.
- Apply input limits, rate limits and abuse controls.
- Use parameterized database access and safe output rendering.
- Define retention/deletion behavior before public production launch.
- Add health checks, structured logs and provider latency/error metrics.

## Deployment posture

Phase 1 should be deployable as one web application/API plus a managed relational database. Keep provider adapters and domain modules separated in code; split services only when scaling or team ownership justifies it.

## Decisions intentionally deferred

Framework, database vendor, hosting platform, authentication vendor, streaming transport and billing provider must be confirmed against the existing repository/toolchain before implementation. This document is a logical baseline, not a claim that these services already exist.
