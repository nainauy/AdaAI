import test from "node:test";
import assert from "node:assert/strict";
import { parseTokenUsage, providerModel, providerRequestId } from "../src/usage.js";

test("usage parser preserves valid provider token facts and infers a missing total", () => {
  assert.deepEqual(parseTokenUsage({ prompt_tokens: 2, prompt_tokens_details: { cached_tokens: 1 }, completion_tokens: 3, total_tokens: 5 }), { promptTokens: 2, cachedPromptTokens: 1, completionTokens: 3, totalTokens: 5 });
  assert.deepEqual(parseTokenUsage({ prompt_tokens: 2, completion_tokens: 3 }), { promptTokens: 2, cachedPromptTokens: null, completionTokens: 3, totalTokens: 5 });
});

test("usage parser rejects missing, malformed, negative, fractional, and inconsistent counts", () => {
  const empty = { promptTokens: null, cachedPromptTokens: null, completionTokens: null, totalTokens: null };
  for (const value of [undefined, null, "bad", {}, { prompt_tokens: -1, completion_tokens: 2 }, { prompt_tokens: 1.5, completion_tokens: 2 }, { prompt_tokens: 2, completion_tokens: 3, total_tokens: -1 }, { prompt_tokens: 2, completion_tokens: 3, total_tokens: 99 }, { prompt_tokens: 2147483647, completion_tokens: 1 }]) {
    assert.deepEqual(parseTokenUsage(value), empty);
  }
  assert.equal(parseTokenUsage({ prompt_tokens: 2, prompt_tokens_details: { cached_tokens: 3 }, completion_tokens: 1 }).cachedPromptTokens, null);
  assert.equal(parseTokenUsage({ prompt_tokens: 2, prompt_tokens_details: { cached_tokens: "bad" }, completion_tokens: 1 }).cachedPromptTokens, null);
});

test("provider metadata is bounded and rejects non-string values", () => {
  assert.equal(providerRequestId(" req-1 "), "req-1");
  assert.equal(providerModel(" model-x "), "model-x");
  assert.equal(providerRequestId("x".repeat(201)), null);
  assert.equal(providerModel(3), null);
});


