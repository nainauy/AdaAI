import pg from "pg";
const { Pool } = pg;
export const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://adaai:adaai_dev_only@localhost:5432/adaai", max: Number(process.env.DB_POOL_MAX ?? 10), connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 });
pool.on("error", error => console.error("Unexpected PostgreSQL pool error", error.message));
export async function initializeDatabase(): Promise<void> {
  // Safe, idempotent compatibility migration for databases created before password auth.
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email)) WHERE email IS NOT NULL");
}
