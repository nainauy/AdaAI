import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PoolClient } from "pg";
import { runMigrations } from "../src/migration-runner.js";

class FakeClient {
  applied = new Map<string, string>();
  statements: string[] = [];
  executedMigrations: string[] = [];
  failOnSql: string | null = null;

  async query(sql: string, values: unknown[] = []): Promise<{ rows: Array<{ checksum: string }>; rowCount: number }> {
    const normalized = sql.trim();
    this.statements.push(normalized);
    if (normalized.startsWith("SELECT checksum FROM schema_migrations")) {
      const checksum = this.applied.get(String(values[0]));
      return { rows: checksum ? [{ checksum }] : [], rowCount: checksum ? 1 : 0 };
    }
    if (normalized.startsWith("INSERT INTO schema_migrations")) {
      this.applied.set(String(values[0]), String(values[1]));
      return { rows: [], rowCount: 1 };
    }
    if (this.failOnSql && normalized.includes(this.failOnSql)) {
      throw new Error("simulated migration failure");
    }
    if (normalized.startsWith("-- migration:")) {
      this.executedMigrations.push(normalized.split("\n")[0]!);
    }
    return { rows: [], rowCount: 0 };
  }
}

async function withMigrations(
  files: Record<string, string>,
  run: (directory: string, client: FakeClient) => Promise<void>
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "adaai-migrations-"));
  const previousDirectory = process.env.DB_MIGRATIONS_DIR;
  try {
    await mkdir(directory, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      await writeFile(join(directory, name), content);
    }
    process.env.DB_MIGRATIONS_DIR = directory;
    await run(directory, new FakeClient());
  } finally {
    if (previousDirectory === undefined) delete process.env.DB_MIGRATIONS_DIR;
    else process.env.DB_MIGRATIONS_DIR = previousDirectory;
    await rm(directory, { recursive: true, force: true });
  }
}

test("migrations run in deterministic filename order and are recorded", async () => {
  await withMigrations({
    "002_second.sql": "-- migration: second\nSELECT 2;",
    "001_first.sql": "-- migration: first\nSELECT 1;"
  }, async (_directory, client) => {
    await runMigrations(client as unknown as PoolClient);
    assert.deepEqual(client.executedMigrations, ["-- migration: first", "-- migration: second"]);
    assert.deepEqual([...client.applied.keys()], ["001_first.sql", "002_second.sql"]);
    assert.equal(client.statements.filter(sql => sql === "COMMIT").length, 2);
  });
});

test("already-applied migrations are skipped without rerunning SQL", async () => {
  await withMigrations({
    "001_first.sql": "-- migration: first\nSELECT 1;"
  }, async (_directory, client) => {
    client.applied.set("001_first.sql", "c".repeat(64));
    const { createHash } = await import("node:crypto");
    client.applied.set("001_first.sql", createHash("sha256").update("-- migration: first\nSELECT 1;").digest("hex"));
    await runMigrations(client as unknown as PoolClient);
    assert.deepEqual(client.executedMigrations, []);
    assert.equal(client.statements.includes("BEGIN"), false);
  });
});

test("modified applied migration is rejected and lock is released", async () => {
  await withMigrations({
    "001_first.sql": "-- migration: changed\nSELECT 2;"
  }, async (_directory, client) => {
    client.applied.set("001_first.sql", "old-checksum");
    await assert.rejects(
      runMigrations(client as unknown as PoolClient),
      /Applied migration was modified: 001_first.sql/
    );
    assert.ok(client.statements.some(sql => sql.includes("pg_advisory_unlock")));
  });
});

test("failed migration rolls back and releases the advisory lock", async () => {
  await withMigrations({
    "001_failure.sql": "-- migration: failure\nSELECT FAIL;"
  }, async (_directory, client) => {
    client.failOnSql = "SELECT FAIL";
    await assert.rejects(
      runMigrations(client as unknown as PoolClient),
      /Database migration failed: 001_failure.sql/
    );
    assert.ok(client.statements.includes("BEGIN"));
    assert.ok(client.statements.includes("ROLLBACK"));
    assert.ok(client.statements.some(sql => sql.includes("pg_advisory_unlock")));
    assert.equal(client.applied.has("001_failure.sql"), false);
  });
});

test("only correctly named numbered SQL files are considered migrations", async () => {
  await withMigrations({
    "001_valid.sql": "-- migration: valid\nSELECT 1;",
    "README.md": "not a migration",
    "notes.sql": "not numbered",
    "bad-name.sql": "not valid"
  }, async (_directory, client) => {
    await runMigrations(client as unknown as PoolClient);
    assert.deepEqual([...client.applied.keys()], ["001_valid.sql"]);
  });
});
