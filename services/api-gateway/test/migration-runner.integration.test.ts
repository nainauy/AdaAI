import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import type { PoolClient } from "pg";
import { runMigrations } from "../src/migration-runner.js";

const databaseUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const migrationsDir = process.env.DB_MIGRATIONS_DIR ?? resolve(process.cwd(), "../../database/schema");
const { Pool } = pg;

async function withIsolatedSchema(run: (client: PoolClient) => Promise<void>): Promise<void> {
  if (!databaseUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required for migration integration tests");
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const schema = `migration_test_${randomUUID().replaceAll("-", "")}`;
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query("SELECT set_config('search_path', $1, false)", [schema]);
    await run(client);
  } finally {
    await client.query("SELECT set_config('search_path', 'public', false)").catch(() => undefined);
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => undefined);
    client.release();
    await pool.end();
  }
}

test("fresh PostgreSQL database applies every migration and records the ledger", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async client => {
    await runMigrations(client);
    const ledger = await client.query<{ version: string; checksum: string }>(
      "SELECT version, checksum FROM schema_migrations ORDER BY version"
    );
    assert.equal(ledger.rowCount, 8);
    assert.deepEqual(ledger.rows.map(row => row.version), [
      "001_initial.sql",
      "002_password_hash.sql",
      "003_auth_sessions.sql",
      "004_rate_limit_buckets.sql",
      "005_auth_session_metadata.sql",
      "006_email_action_tokens.sql",
      "007_auth_refresh_tokens.sql",
      "008_usage_records.sql"
    ]);
    assert.ok(ledger.rows.every(row => /^[a-f0-9]{64}$/.test(row.checksum)));
    const tables = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()"
    );
    const names = new Set(tables.rows.map(row => row.table_name));
    for (const required of ["users", "conversations", "messages", "user_preferences", "auth_sessions", "rate_limit_buckets", "email_action_tokens", "auth_refresh_tokens", "usage_records", "schema_migrations"]) {
      assert.ok(names.has(required), `missing table ${required}`);
    }
    const sessionColumns = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'auth_sessions'"
    );
    const columns = new Set(sessionColumns.rows.map(row => row.column_name));
    for (const required of ["device_label", "device_type", "browser", "ip_hash"]) assert.ok(columns.has(required));
    const userColumns = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users'"
    );
    assert.ok(userColumns.rows.some(row => row.column_name === "password_hash"));
    assert.ok(userColumns.rows.some(row => row.column_name === "email_verified_at"));
  });
});

test("upgrade of a legacy baseline preserves existing user data and applies only pending migrations", { skip: !databaseUrl }, async () => {
  await withIsolatedSchema(async client => {
    const baseline = await readFile(resolve(migrationsDir, "001_initial.sql"), "utf8");
    await client.query(baseline);
    const inserted = await client.query<{ id: string }>(
      "INSERT INTO users(email, display_name, auth_provider) VALUES ($1, $2, $3) RETURNING id",
      ["legacy-user@adaai.test", "Legacy User", "password"]
    );
    const userId = inserted.rows[0]!.id;

    await runMigrations(client);

    const preserved = await client.query<{ id: string; email: string; display_name: string }>(
      "SELECT id, email, display_name FROM users WHERE id = $1",
      [userId]
    );
    assert.deepEqual(preserved.rows[0], {
      id: userId,
      email: "legacy-user@adaai.test",
      display_name: "Legacy User"
    });
    const ledger = await client.query<{ version: string }>(
      "SELECT version FROM schema_migrations ORDER BY version"
    );
    assert.deepEqual(ledger.rows.map(row => row.version), [
      "001_initial.sql",
      "002_password_hash.sql",
      "003_auth_sessions.sql",
      "004_rate_limit_buckets.sql",
      "005_auth_session_metadata.sql",
      "006_email_action_tokens.sql",
      "007_auth_refresh_tokens.sql",
      "008_usage_records.sql"
    ]);
    const columns = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'auth_sessions'"
    );
    const sessionColumns = new Set(columns.rows.map(row => row.column_name));
    for (const required of ["device_label", "device_type", "browser", "ip_hash"]) assert.ok(sessionColumns.has(required));
  });
});

