import test from "node:test";
import assert from "node:assert/strict";
import { runRetentionCleanup } from "../src/retention-cleanup.js";

function fakeDatabase(lockAcquired = true) {
  const calls: string[] = [];
  let released = false;

  const client = {
    async query(sql: string) {
      calls.push(sql.trim().replace(/\s+/g, " "));
      if (sql.includes("pg_try_advisory_xact_lock")) {
        return { rows: [{ locked: lockAcquired }], rowCount: 1 };
      }
      if (sql.includes("DELETE FROM rate_limit_buckets")) return { rows: [], rowCount: 12 };
      if (sql.includes("DELETE FROM email_action_tokens")) return { rows: [], rowCount: 4 };
      if (sql.includes("DELETE FROM auth_sessions")) return { rows: [], rowCount: 3 };
      return { rows: [], rowCount: null };
    },
    release() { released = true; }
  };

  return {
    database: { async connect() { return client; } } as never,
    calls,
    wasReleased: () => released
  };
}

test("retention cleanup deletes only aged records under a transaction advisory lock", async () => {
  const fake = fakeDatabase();
  const result = await runRetentionCleanup(fake.database);

  assert.deepEqual(result, {
    skipped: false,
    rateLimitBucketsDeleted: 12,
    authSessionsDeleted: 3,
    emailActionTokensDeleted: 4
  });
  assert.match(fake.calls[1], /pg_try_advisory_xact_lock/);
  assert.match(fake.calls[2], /rate_limit_buckets.*expires_at < now\(\) - interval '1 day'/);
  assert.match(fake.calls[3], /email_action_tokens.*expires_at < now\(\) - interval '30 days'/);
  assert.match(fake.calls[3], /consumed_at.*interval '30 days'/);
  assert.match(fake.calls[4], /auth_sessions.*expires_at < now\(\) - interval '30 days'/);
  assert.match(fake.calls[4], /revoked_at.*interval '30 days'/);
  assert.equal(fake.calls.at(-1), "COMMIT");
  assert.equal(fake.wasReleased(), true);
});

test("retention cleanup skips safely when another replica owns the lock", async () => {
  const fake = fakeDatabase(false);
  const result = await runRetentionCleanup(fake.database);

  assert.deepEqual(result, {
    skipped: true,
    rateLimitBucketsDeleted: 0,
    authSessionsDeleted: 0,
    emailActionTokensDeleted: 0
  });
  assert.equal(fake.calls.includes("COMMIT"), false);
  assert.equal(fake.calls.at(-1), "ROLLBACK");
  assert.equal(fake.wasReleased(), true);
});

test("retention cleanup rolls back and releases the client on database errors", async () => {
  let released = false;
  const database = {
    async connect() {
      return {
        async query(sql: string) {
          if (sql.includes("pg_try_advisory_xact_lock")) return { rows: [{ locked: true }], rowCount: 1 };
          if (sql.includes("DELETE FROM rate_limit_buckets")) throw new Error("database unavailable");
          return { rows: [], rowCount: null };
        },
        release() { released = true; }
      };
    }
  } as never;

  await assert.rejects(() => runRetentionCleanup(database), /database unavailable/);
  assert.equal(released, true);
});
