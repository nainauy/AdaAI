export type TokenUsage = { promptTokens: number | null; cachedPromptTokens: number | null; completionTokens: number | null; totalTokens: number | null };

function tokenCount(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 2_147_483_647 ? value as number : null;
}

export function parseTokenUsage(value: unknown): TokenUsage {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { promptTokens: null, cachedPromptTokens: null, completionTokens: null, totalTokens: null };
  }
  const usage = value as Record<string, unknown>;
  const promptTokens = tokenCount(usage.prompt_tokens);
  const promptDetails = usage.prompt_tokens_details;
  const cachedPromptTokens = promptDetails && typeof promptDetails === "object" && !Array.isArray(promptDetails)
    ? tokenCount((promptDetails as Record<string, unknown>).cached_tokens) : null;
  const completionTokens = tokenCount(usage.completion_tokens);
  const hasReportedTotal = Object.prototype.hasOwnProperty.call(usage, "total_tokens");
  const reportedTotal = hasReportedTotal ? tokenCount(usage.total_tokens) : null;
  const inferredTotal = promptTokens !== null && completionTokens !== null && promptTokens + completionTokens <= 2_147_483_647
    ? promptTokens + completionTokens : null;
  if (promptTokens === null || completionTokens === null || (hasReportedTotal && (reportedTotal === null || reportedTotal !== inferredTotal)) || inferredTotal === null) {
    return { promptTokens: null, cachedPromptTokens: null, completionTokens: null, totalTokens: null };
  }
  return { promptTokens, cachedPromptTokens: cachedPromptTokens !== null && cachedPromptTokens <= promptTokens ? cachedPromptTokens : null, completionTokens, totalTokens: reportedTotal ?? inferredTotal };
}

export function providerRequestId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : null;
}

export function providerModel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : null;
}


