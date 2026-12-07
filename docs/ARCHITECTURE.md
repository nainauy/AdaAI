# AdaAI — Phase 1 Architecture

## Technical direction
- Web: Next.js 15, React 19, TypeScript.
- Services: Node.js 22, Fastify, TypeScript, pnpm workspace.
- Data: PostgreSQL system of record; Redis reserved for cache/session/rate-limit workloads.
- Deployment: Docker Compose locally and portable cloud containers.
- AI: provider-neutral Model Gateway with an OpenAI-compatible adapter.

## Request path
Browser → Next.js same-origin routes → API Gateway → PostgreSQL and Model Gateway → LLM provider.

## Implemented
- Email/password registration/login with bcrypt password hashing and signed HS256 JWTs.
- Next.js server routes store JWT in an HttpOnly, SameSite=Lax cookie; browser JavaScript cannot read the token.
- Conversation list and message retrieval are authenticated and owner-scoped.
- Chat requests require a valid bearer token; successful user and assistant turns are persisted together in a PostgreSQL transaction.
- New conversations are created on the first successful chat turn.
- API Gateway performs an idempotent startup compatibility migration for password_hash and case-insensitive email uniqueness.

## API
| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | /v1/auth/register | No | Register |
| POST | /v1/auth/login | No | Login |
| GET | /v1/auth/me | Bearer | Current user |
| POST/GET | /v1/conversations | Bearer | Create/list own conversations |
| GET | /v1/conversations/:id/messages | Bearer | Read own messages |
| POST | /v1/chat/completions | Bearer | Generate and persist a turn |
| GET | /health | No | API/database health |

Web app exposes same-origin routes under /api/v1 for auth, conversations and chat. Session cookie is HttpOnly, SameSite=Lax, path=/, and Secure in production.

## Security and production limitations
This is a functional MVP foundation, not yet a public production identity system. Add email verification, password reset, login/register rate limits, refresh-token rotation/revocation, CSRF protection appropriate to cookie-authenticated mutations, abuse controls, audit events, secret management, TLS, backups and data retention/deletion workflows. The Compose JWT fallback is local-development-only; override it in every shared environment. Consider applying Origin checks/CSRF tokens before public deployment.
