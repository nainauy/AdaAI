import pg from "pg";
import { runMigrations } from "./migration-runner.js";

const { Pool } = pg;
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://adaai:adaai_dev_only@localhost:5432/adaai",
  max: Number(process.env.DB_POOL_MAX ?? 10),
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000
});
pool.on("error", error => console.error("Unexpected PostgreSQL pool error", error.message));

export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await runMigrations(client);
  } finally {
    client.release();
  }
}
