import type { Pool } from "pg";

type CleanupDatabase = Pick<Pool, "connect">;

export type RetentionCleanupResult = {
  skipped: boolean;
  rateLimitBucketsDeleted: number;
  authSessionsDeleted: number;
  emailActionTokensDeleted: number;
};

const CLEANUP_LOCK_ID = 73120421;
const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Removes only data that has passed its retention window.
 * A transaction-scoped advisory lock ensures only one API replica performs
 * cleanup at a time without relying on process-local coordination.
 */
export async function runRetentionCleanup(database: CleanupDatabase): Promise<RetentionCleanupResult> {
  const client = await database.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const lock = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_xact_lock($1) AS locked",
      [CLEANUP_LOCK_ID]
    );

    if (!lock.rows[0]?.locked) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { skipped: true, rateLimitBucketsDeleted: 0, authSessionsDeleted: 0, emailActionTokensDeleted: 0 };
    }

    // Keep expired rate-limit counters for one extra day for diagnosis.
    const buckets = await client.query(
      "DELETE FROM rate_limit_buckets WHERE expires_at < now() - interval '1 day'"
    );

    // Keep consumed or expired email action tokens for 30 days, then remove them.
    const emailTokens = await client.query(
      `DELETE FROM email_action_tokens
       WHERE expires_at < now() - interval '30 days'
          OR (consumed_at IS NOT NULL AND consumed_at < now() - interval '30 days')`
    );

    // Preserve expired or revoked session records for at least 30 days.
    // Active sessions are never eligible for deletion; refresh tokens cascade with sessions.
    const sessions = await client.query(
      `DELETE FROM auth_sessions
       WHERE expires_at < now() - interval '30 days'
          OR (revoked_at IS NOT NULL AND revoked_at < now() - interval '30 days')`
    );

    await client.query("COMMIT");
    transactionOpen = false;

    return {
      skipped: false,
      rateLimitBucketsDeleted: buckets.rowCount ?? 0,
      authSessionsDeleted: sessions.rowCount ?? 0,
      emailActionTokensDeleted: emailTokens.rowCount ?? 0
    };
  } catch (error) {
    if (transactionOpen) {
      await client.query("ROLLBACK").catch(() => undefined);
    }
    throw error;
  } finally {
    client.release();
  }
}

function configuredInterval(): number {
  const configured = Number(process.env.RETENTION_CLEANUP_INTERVAL_MS ?? DEFAULT_INTERVAL_MS);
  return Number.isFinite(configured) && configured >= 60_000 ? configured : DEFAULT_INTERVAL_MS;
}

/** Starts an immediate cleanup and repeats it every six hours by default. */
export function startRetentionCleanup(database: CleanupDatabase): () => void {
  const execute = (): void => {
    void runRetentionCleanup(database)
      .then(result => {
        if (!result.skipped) console.info("AdaAI retention cleanup completed", result);
      })
      .catch(error => console.error("AdaAI retention cleanup failed", error));
  };

  execute();
  const timer = setInterval(execute, configuredInterval());
  timer.unref();
  return () => clearInterval(timer);
}
