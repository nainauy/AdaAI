import pg from "pg";
const { Pool } = pg;
export const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://adaai:adaai_dev_only@localhost:5432/adaai", max: Number(process.env.DB_POOL_MAX ?? 10), connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 });
pool.on("error", error => console.error("Unexpected PostgreSQL pool error", error.message));
export async function initializeDatabase(): Promise<void> {
  // Idempotent compatibility migrations for existing installations.
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email)) WHERE email IS NOT NULL");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_sessions (
      id UUID PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ
    )
  `);
  await pool.query("ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS device_label TEXT NOT NULL DEFAULT 'Unknown device'");
  await pool.query("ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS device_type TEXT NOT NULL DEFAULT 'unknown'");
  await pool.query("ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS browser TEXT");
  await pool.query("ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS ip_hash TEXT");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_expires ON auth_sessions(user_id, expires_at DESC)");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rate_limit_buckets (
      bucket_key TEXT NOT NULL,
      window_start TIMESTAMPTZ NOT NULL,
      hits INTEGER NOT NULL CHECK (hits > 0),
      expires_at TIMESTAMPTZ NOT NULL,
      PRIMARY KEY (bucket_key, window_start)
    )
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires ON rate_limit_buckets(expires_at)");
}
