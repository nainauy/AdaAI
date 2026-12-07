import test from "node:test";
import assert from "node:assert/strict";
import { consumeRateLimit } from "../src/rate-limit.js";

test("rate limiter uses one atomic PostgreSQL upsert decision", async () => {
  let capturedSql = "";
  let capturedValues: unknown[] = [];
  const database = {
    async query(sql: string, values: unknown[]) {
      capturedSql = sql;
      capturedValues = values;
      return { rows: [{ allowed: true, retry_after_seconds: 42 }], rowCount: 1 };
    }
  };

  const result = await consumeRateLimit(database as never, "login:ip:hashed", 30, 900);
  assert.deepEqual(result, { allowed: true, retryAfterSeconds: 42 });
  assert.match(capturedSql, /ON CONFLICT \(bucket_key, window_start\)/);
  assert.match(capturedSql, /WHERE rate_limit_buckets\.hits < \$3/);
  assert.deepEqual(capturedValues, ["login:ip:hashed", 900, 30]);
});

test("rate limiter returns a retry interval when the shared bucket is exhausted", async () => {
  const database = {
    async query() {
      return { rows: [{ allowed: false, retry_after_seconds: "17" }], rowCount: 1 };
    }
  };
  const result = await consumeRateLimit(database as never, "register:ip:hashed", 10, 3600);
  assert.deepEqual(result, { allowed: false, retryAfterSeconds: 17 });
});

test("rate limiter rejects invalid bucket configuration", async () => {
  await assert.rejects(
    () => consumeRateLimit({ query: async () => ({ rows: [], rowCount: 0 }) } as never, "", 10, 60),
    /Invalid rate-limit bucket configuration/
  );
});
