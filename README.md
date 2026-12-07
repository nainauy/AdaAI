# AdaAI

Consumer-first AI platform for everyday life. AdaAI is designed to make useful AI approachable to non-specialists and extensible to developer and enterprise workflows.

## Phase 1 technical baseline

- **Web:** Next.js 15 + React 19 + TypeScript
- **Services:** independently deployable Fastify/TypeScript API Gateway and Model Gateway
- **Data foundation:** PostgreSQL schema and Redis infrastructure in Docker Compose
- **Runtime:** Node.js 22, pnpm workspace, Docker containers
- **Deployment:** local Docker Compose and portable container images for cloud deployment
- **AI provider:** OpenAI-compatible Chat Completions adapter; credentials remain server-side

## Documentation

- [Product Vision & Scope](docs/PRODUCT_VISION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)

## Quick start — Docker

1. Copy `.env.example` to `.env`.
2. Set `OPENAI_API_KEY` in `.env` to enable model responses.
3. Run `docker compose up --build`.
4. Open `http://localhost:3000`.

The web app is served on port 3000, API Gateway on 4000, Model Gateway on 4100, PostgreSQL on 5432 and Redis on 6379. Without a provider key, the UI and service health endpoints still start, but chat requests return a clear configuration error.

## Local development

Requires Node.js 22 and pnpm 10. Run `pnpm install`, then set `OPENAI_API_KEY` in your shell and run `pnpm dev`. The app uses the same local service ports as Docker Compose.

## Current implementation status

Implemented: responsive chat shell, same-origin chat proxy, API Gateway, Model Gateway provider adapter, Docker Compose, PostgreSQL schema baseline and GitHub Actions CI workflow.

Not yet implemented: authentication, persistent conversation APIs, database migrations/ORM, Redis-backed caching/rate limiting, streaming responses, billing and production deployment automation. Do not treat this branch as production-ready until these controls and tests are complete.

## Working branch

`feature/phase1-foundation`
