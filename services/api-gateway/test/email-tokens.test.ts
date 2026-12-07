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


test("email action token consumption hashes the token and scopes by purpose", async () => {
  const token = "opaque-token-value-that-is-long-enough-for-tests";
  let capturedSql = "";
  let capturedValues: unknown[] = [];
  const client = {
    async query(sql: string, values: unknown[]) {
      capturedSql = sql;
      capturedValues = values;
      return { rows: [{ user_id: "user-42" }] };
    }
  } as unknown as import("pg").PoolClient;

  const { consumeEmailActionToken } = await import("../src/email-tokens.js");
  const userId = await consumeEmailActionToken(client, token, "verify_email");

  assert.equal(userId, "user-42");
  assert.match(capturedSql, /consumed_at IS NULL/);
  assert.match(capturedSql, /expires_at > now\(\)/);
  assert.match(capturedSql, /purpose = \$2/);
  assert.deepEqual(capturedValues, [hashEmailActionToken(token), "verify_email"]);
});

test("email action token consumption rejects malformed tokens without a database query", async () => {
  let queried = false;
  const client = {
    async query() {
      queried = true;
      return { rows: [] };
    }
  } as unknown as import("pg").PoolClient;

  const { consumeEmailActionToken } = await import("../src/email-tokens.js");
  assert.equal(await consumeEmailActionToken(client, "short", "verify_email"), null);
  assert.equal(queried, false);
});

test("email action token consumption returns null for expired, reused, unknown, or wrong-purpose tokens", async () => {
  const token = "opaque-token-value-that-is-long-enough-for-tests";
  const client = {
    async query() {
      return { rows: [] };
    }
  } as unknown as import("pg").PoolClient;

  const { consumeEmailActionToken } = await import("../src/email-tokens.js");
  assert.equal(await consumeEmailActionToken(client, token, "verify_email"), null);
  assert.equal(await consumeEmailActionToken(client, token, "password_reset"), null);
});
