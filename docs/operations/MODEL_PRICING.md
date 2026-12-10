# Model pricing and cost estimates

AdaAI stores provider-reported token facts separately from estimated provider cost. The initial catalog is explicitly scoped to the OpenAI standard API and USD; it is not a customer billing schedule or a provider invoice.

## Initial catalog

Pricing version `openai-standard-2026-12-10-v1` applies from `2026-12-10 00:00 UTC` for `gpt-4.1-mini` and its `gpt-4.1-mini-2025-04-14` snapshot:

| Token class | USD per 1 million tokens |
| --- | ---: |
| Input | 0.40 |
| Cached input | 0.10 |
| Output | 1.60 |

Source: [OpenAI GPT-4.1 mini model pricing](https://developers.openai.com/api/docs/models/gpt-4.1-mini). The model page currently marks this model deprecated; this catalog row records the published standard rates and does not change the configured model.

## Calculation rules

- Cost is calculated only when `MODEL_PROVIDER=openai`, the returned model matches a catalog entry, and prompt, cached-prompt, and completion token counts are all valid.
- Missing cached-token details suppress the estimate; cached tokens use their separate rate and are subtracted from uncached input tokens.
- Unknown providers/models and failed or aborted attempts retain no estimated cost. No provider price is inferred from an OpenAI-compatible API shape.
- Estimates are stored with a pricing-version ID and currency in the same usage record. Pricing rows are append-only; a rate change requires a new version and effective timestamp.
- The estimate covers standard token rates only. It excludes regional/priority uplifts, discounts, taxes, non-token tool charges, and any customer markup. Do not present it as an invoice amount.

When changing `OPENAI_BASE_URL` away from OpenAI, set `MODEL_PROVIDER` to that provider's key and add a sourced, versioned catalog row before expecting cost estimates.

