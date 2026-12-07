# AdaAI — Phase 1 Architecture

## Technical direction
- Frontend: Next.js 15, React 19, TypeScript.
- Services: Node.js 22, Fastify, TypeScript, pnpm workspace.
- Data: PostgreSQL system of record; Redis reserved for cache/session/rate-limit workloads.
- Deployment: Docker Compose locally and portable cloud containers.
- AI: provider-neutral Model Gateway with an OpenAI-compatible adapter.

## Runtime boundaries
```mermaid
flowchart LR
 B[Browser] --> WEB[Next.js Web]
 WEB -->|same-origin proxy| API[API Gateway]
 API -->|auth and conversation APIs| PG[(PostgreSQL)]
 API --> MG[Model Gateway]
 MG --> LLM[External LLM Provider]
 API -. future cache .-> REDIS[(Redis)]
```

Web, API Gateway and Model Gateway are separately deployable processes. Identity and conversation domains are implemented as modules/routes in the API Gateway for now, avoiding premature microservice proliferation; they can be extracted when scale or team ownership requires it.

## Implemented capabilities
- API Gateway validates chat payloads and routes model requests.
- Model Gateway owns provider credentials.
- Email/password registration and login use bcrypt password hashing and signed HS256 JWT access tokens.
- Conversation create/list and message create/list APIs persist to PostgreSQL.
- Conversation reads/writes are scoped by authenticated user ID; foreign or unknown IDs return 404.
- PostgreSQL schema is initialized by the official image init mechanism on fresh Compose volumes.
- Health endpoint verifies PostgreSQL connectivity.

## API surface
| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | /v1/auth/register | No | Create account |
| POST | /v1/auth/login | No | Issue access token |
| GET | /v1/auth/me | Bearer | Current user |
| POST | /v1/conversations | Bearer | Create conversation |
| GET | /v1/conversations | Bearer | List own conversations |
| GET | /v1/conversations/:id/messages | Bearer | Read own messages |
| POST | /v1/conversations/:id/messages | Bearer | Append own message |
| POST | /v1/chat/completions | MVP: no | Model completion |
| GET | /health | No | API and DB health |

All database queries use parameters. Passwords are never returned. Passwords must be 12–128 characters; JWT secret must be at least 32 characters.

## Database
- 001_initial.sql: users, conversations, messages, preferences.
- 002_auth_password.sql: password hash and case-insensitive email uniqueness.
- Compose mounts schema files into /docker-entrypoint-initdb.d; this runs only for a new data volume. Existing volumes need controlled migration application.

## Security limitations before public production
This is a functional foundation, not a production identity system. Add email verification, password reset, login/register rate limits, refresh-token rotation/revocation, CSRF strategy for browser token storage, abuse controls, audit events, secret management, TLS, backups and retention/deletion workflows. Chat completion remains unauthenticated for compatibility with the existing UI; protect it before public exposure. Compose has a local-only JWT fallback; override it in every shared environment.

## Deferred
OAuth/OIDC, streaming SSE, multi-provider registry, usage metering, billing, moderation and deployment automation.
