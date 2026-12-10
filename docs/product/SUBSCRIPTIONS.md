# Subscription foundation policy

Status: foundation policy for internal implementation; not a public offer or pricing schedule.

## Initial product rules

- AdaAI starts with one assignable plan: `free` version 1. Every new account receives it automatically, and existing accounts are backfilled when the migration runs.
- The free plan grants `chat.access`, `chat.streaming`, `usage.read_own`, `account.export`, and `account.delete`.
- Entitlements are evaluated by the server. A missing, inactive, expired, or unrecognized entitlement denies the protected capability. Clients cannot submit or override plan grants.
- Current request, prompt-size, and output-token ceilings remain service-wide abuse and reliability safeguards. They are not included-usage promises or paid-plan quotas.
- Plan versions and their entitlements are append-only. A policy change creates a new plan version; it does not rewrite historical grants.

## Deliberately unset

- No paid plans, trial, prices, checkout, invoices, payment-method storage, refunds, or taxes are enabled.
- No payment provider is selected. Provider choice depends on launch markets, business eligibility, currencies, tax handling, and operational requirements. Do not add provider-specific fields or APIs until those decisions are made.
- Internal model-cost estimates are not exposed as customer charges and do not determine plan access.

## Future billing boundary

When paid plans are approved, model provider billing separately from customer billing. A provider adapter may report trusted subscription lifecycle events into an internal plan-assignment boundary. Only validated server-side events may grant paid entitlements; browser redirects or client-supplied plan IDs are never proof of payment. Store opaque provider references only if required, verify webhooks, and deduplicate event IDs before changing entitlements.

Before enabling a paid plan, decide target markets, plan benefits and limits, displayed currency and tax treatment, cancellation and grace-period behavior, refund policy, and the payment provider. Add those decisions and their testable state transitions here before opening checkout.

