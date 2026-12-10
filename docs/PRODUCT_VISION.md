# AdaAI — Product Vision

## Product direction

AdaAI is a global, consumer-first AI platform for everyday life. It should make useful AI capabilities approachable to non-specialists while retaining a clear path to developer and enterprise capabilities.

- **Audience:** everyday consumers first; professionals and teams as later expansion segments.
- **Platforms:** responsive web first, mobile-ready experience and architecture.
- **Experience:** conversational assistant plus focused task experiences.
- **Differentiation:** help users complete meaningful outcomes, not merely exchange prompts; preserve context, guide workflows, and make outputs actionable.

## Product principles

1. **Outcome-first:** organize around what the user is trying to accomplish.
2. **Simple by default:** advanced controls remain available without overwhelming new users.
3. **Trustworthy:** communicate uncertainty, cite external information when available, and protect user data.
4. **Model-flexible:** avoid hard coupling the product to one model provider.
5. **Progressive capability:** consumer workflows first; developer and enterprise extensions later.
6. **Accessible everywhere:** responsive, fast, localization-ready UX.

## Phase 1 — Foundation MVP

### In scope
- Product shell: landing, sign-in entry points, app workspace and responsive navigation.
- Unified chat experience with conversation history.
- Model-provider abstraction behind a server-side interface.
- Basic user preferences and conversation persistence.
- Clear loading, error, retry and empty states.
- Privacy and safety baseline; secrets remain server-side.
- Basic telemetry hooks without collecting unnecessary message content.
- Developer documentation and local setup.

### Out of scope for Phase 1
- Training or hosting foundation models.
- Autonomous agents that take external actions without confirmation.
- Complex team workspaces, billing and enterprise administration.
- Full native mobile applications.
- IDE integration implementation (tracked as an adjacent AdaCopilot workstream).

## Initial success measures

- A new user can reach the first useful response with minimal setup.
- A user can return and continue a previous conversation.
- Provider failures are handled gracefully and do not expose secrets.
- Core screens work on mobile and desktop widths.
- The application can add or replace model providers without rewriting chat UX.

## Open decisions to validate before production
- Initial model providers and commercial API accounts.
- Authentication provider and account lifecycle.
- Data residency, retention and deletion policy.
- Subscription tiers, quotas and payment provider.
- Initial launch languages and target markets.

The internal provider-neutral subscription baseline is documented in `docs/product/SUBSCRIPTIONS.md`; paid tiers, pricing, target markets, and payment provider remain open production decisions.

