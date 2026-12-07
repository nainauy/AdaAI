import { createHash } from "node:crypto";
import { access, readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { PoolClient } from "pg";

const LOCK_KEY = "784219630451";
const MIGRATION_NAME = /^[0-9]{3}_[a-z0-9_]+\.sql$/;

async function resolveMigrationsDirectory(): Promise<string> {
  const candidates = [
    process.env.DB_MIGRATIONS_DIR,
    resolve(process.cwd(), "migrations"),
    resolve(process.cwd(), "../../database/schema")
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next supported runtime location.
    }
  }
  throw new Error("Database migrations directory not found. Set DB_MIGRATIONS_DIR.");
}

/**
 * Applies ordered SQL migrations while holding a PostgreSQL session advisory lock.
 * Each migration and its ledger entry commit atomically. Existing databases are
 * upgraded in place because all shipped schema migrations are additive/idempotent.
 */
export async function runMigrations(client: PoolClient): Promise<void> {
  const directory = await resolveMigrationsDirectory();
  await client.query("SELECT pg_advisory_lock($1::bigint)", [LOCK_KEY]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const names = (await readdir(directory))
      .filter(name => MIGRATION_NAME.test(name))
      .sort();

    for (const name of names) {
      const sql = await readFile(resolve(directory, name), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const existing = await client.query<{ checksum: string }>(
        "SELECT checksum FROM schema_migrations WHERE version = $1",
        [name]
      );
      if (existing.rowCount) {
        if (existing.rows[0]!.checksum !== checksum) {
          throw new Error(`Applied migration was modified: ${name}. Add a new migration instead.`);
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations(version, checksum) VALUES ($1, $2)",
          [name, checksum]
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Database migration failed: ${name}`, { cause: error });
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1::bigint)", [LOCK_KEY]);
  }
}
