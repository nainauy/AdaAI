import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import pg from "pg";
import type { Pool, PoolClient } from "pg";
import { runMigrations } from "../src/migration-runner.js";
import { consumeEmailActionToken, hashEmailActionToken, issueEmailActionToken } from "../src/email-tokens.js";

const databaseUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const migrationsDir = process.env.DB_MIGRATIONS_DIR ?? resolve(process.cwd(), "../../database/schema");
const { Pool: PgPool } = pg;

async function withIsolatedSchema(run: (pool: Pool, client: PoolClient) => Promise<void>): Promise<void> {
  if (!databaseUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required for email token integration tests");
  const pool = new PgPool({ connectionString: databaseUrl, max: 4 });
  const schema = "email_token_test_" + randomUUID().replaceAll("-", "");
  const client = await pool.connect();
  try {
    await client.query('CREATE SCHEMA "' + schema + '"');
    await client.query("SELECT set_config('search_path', $1, false)", [schema]);
    process.env.DB_MIGRATIONS_DIR = migrationsDir;
    await runMigrations(client);
    await run(pool, client);
  } finally {
    await client.query("SELECT set_config('search_path', 'public', false)").catch(() => undefined);
    await client.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE').catch(() => undefined);
    client.release();
    await pool.end();
  }
}

async function createUser(client: PoolClient): Promise<string> {
  const result = await client.query<{ id: string }>(
    "INSERT INTO users(email, display_name, auth_provider) VALUES($1, $2, 'password') RETURNING id",
    ["token-test+" + randomUUID() + "@adaai.test", "Token Integration Test"]
  );
  return result.rows[0]!.id;
}

test("PostgreSQL email verification token is hash-only, valid once, and purpose-scoped", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async (_pool, client) => {
    const userId = await createUser(client);
    const token = await issueEmailActionToken(client, userId, "verify_email", 1800);
    const stored = await client.query<{ token_hash: string; purpose: string }>(
      "SELECT token_hash, purpose FROM email_action_tokens WHERE user_id=$1", [userId]
    );
    assert.equal(stored.rowCount, 1);
    assert.equal(stored.rows[0]!.token_hash, hashEmailActionToken(token));
    assert.notEqual(stored.rows[0]!.token_hash, token);
    assert.equal(stored.rows[0]!.purpose, "verify_email");
    assert.equal(await consumeEmailActionToken(client, token, "password_reset"), null);
    assert.equal(await consumeEmailActionToken(client, token, "verify_email"), userId);
    assert.equal(await consumeEmailActionToken(client, token, "verify_email"), null);
  });
});

test("PostgreSQL rejects expired and malformed email action tokens", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async (_pool, client) => {
    const userId = await createUser(client);
    const token = await issueEmailActionToken(client, userId, "password_reset", 1800);
    await client.query("UPDATE email_action_tokens SET created_at=now()-interval '2 seconds', expires_at=now()-interval '1 second' WHERE token_hash=$1", [hashEmailActionToken(token)]);
    assert.equal(await consumeEmailActionToken(client, token, "password_reset"), null);
    assert.equal(await consumeEmailActionToken(client, "invalid", "password_reset"), null);
  });
});

test("issuing a replacement invalidates the previous outstanding token", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async (_pool, client) => {
    const userId = await createUser(client);
    const previous = await issueEmailActionToken(client, userId, "verify_email", 1800);
    const replacement = await issueEmailActionToken(client, userId, "verify_email", 1800);
    assert.equal(await consumeEmailActionToken(client, previous, "verify_email"), null);
    assert.equal(await consumeEmailActionToken(client, replacement, "verify_email"), userId);
  });
});

test("concurrent PostgreSQL consumption allows exactly one successful use", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async (pool, client) => {
    const userId = await createUser(client);
    const token = await issueEmailActionToken(client, userId, "password_reset", 1800);
    const second = await pool.connect();
    try {
      const schema = await client.query<{ schema_name: string }>("SELECT current_schema() AS schema_name");
      await second.query("SELECT set_config('search_path', $1, false)", [schema.rows[0]!.schema_name]);
      const results = await Promise.all([
        consumeEmailActionToken(client, token, "password_reset"),
        consumeEmailActionToken(second, token, "password_reset")
      ]);
      assert.equal(results.filter(result => result === userId).length, 1);
      assert.equal(results.filter(result => result === null).length, 1);
    } finally { second.release(); }
  });
});
