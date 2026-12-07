# AdaAI

Consumer-first AI platform for everyday life, designed to make useful AI approachable to non-specialists and extensible to developer and enterprise workflows.

## Phase 1 stack
- Web: Next.js 15 + React 19 + TypeScript.
- Services: independently deployable Fastify/TypeScript API Gateway and Model Gateway.
- Data: PostgreSQL system of record; Redis runtime provisioned.
- Runtime: Node.js 22, pnpm workspace, Docker.
- AI: OpenAI-compatible adapter; provider credentials remain server-side.

## Quick start
1. Copy .env.example to .env.
2. Set JWT_SECRET to a random secret of at least 32 characters.
3. Set OPENAI_API_KEY to enable model responses.
4. Run docker compose up --build.
5. Open http://localhost:3000.

API Gateway: 4000; Model Gateway: 4100; PostgreSQL: 5432; Redis: 6379. PostgreSQL initializes schema files on first volume creation.

## Authentication and conversation APIs
Register with POST /v1/auth/register using email, password and optional displayName. Login with POST /v1/auth/login. Both return a Bearer access token. Use it for GET /v1/auth/me, POST/GET /v1/conversations and conversation message endpoints. Passwords are bcrypt-hashed and conversation ownership is enforced server-side.

See [Architecture](docs/ARCHITECTURE.md), [Product Vision](docs/PRODUCT_VISION.md) and [Roadmap](docs/ROADMAP.md).

## Production readiness
Still required: email verification, password recovery, abuse/rate controls, refresh-token lifecycle and session revocation, CSRF/Origin protection, streaming, billing, observability, managed secrets, backups and production deployment controls. Browser sessions currently use an HttpOnly, SameSite cookie; this MVP is not yet production-ready. Do not expose this MVP publicly as a production identity service.
