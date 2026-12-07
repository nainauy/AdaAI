import test from "node:test";
import assert from "node:assert/strict";
import { createOpaqueEmailToken, hashEmailActionToken } from "../src/email-tokens.js";

test("email action tokens are cryptographically random URL-safe values", () => {
  const first = createOpaqueEmailToken();
  const second = createOpaqueEmailToken();
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
});

test("email action token hashes are stable SHA-256 hex digests", () => {
  const token = "a".repeat(43);
  const first = hashEmailActionToken(token);
  assert.equal(first, hashEmailActionToken(token));
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, token);
});
