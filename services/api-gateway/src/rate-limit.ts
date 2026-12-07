import type { Pool } from "pg";

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

/**
 * PostgreSQL-backed fixed-window limiter. The single INSERT .. ON CONFLICT
 * statement is atomic across API replicas; no process-local state is used.
 */
export async function consumeRateLimit(
  database: Pick<Pool, "query">,
  bucketKey: string,
  maxHits: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  if (!bucketKey || !Number.isInteger(maxHits) || maxHits < 1 || !Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new Error("Invalid rate-limit bucket configuration.");
  }

  const result = await database.query<{
    allowed: boolean;
    retry_after_seconds: number | string;
  }>(
    `WITH current_window AS (
       SELECT to_timestamp(
         floor(extract(epoch FROM clock_timestamp()) / $2::double precision) * $2::double precision
       ) AS window_start
     ),
     upserted AS (
       INSERT INTO rate_limit_buckets (bucket_key, window_start, hits, expires_at)
       SELECT $1, window_start, 1, window_start + make_interval(secs => $2::double precision)
       FROM current_window
       ON CONFLICT (bucket_key, window_start)
       DO UPDATE SET hits = rate_limit_buckets.hits + 1
       WHERE rate_limit_buckets.hits < $3
       RETURNING expires_at
     )
     SELECT TRUE AS allowed,
       GREATEST(1, CEIL(extract(epoch FROM (expires_at - clock_timestamp()))))::integer AS retry_after_seconds
     FROM upserted
     UNION ALL
     SELECT FALSE AS allowed,
       GREATEST(1, CEIL(extract(epoch FROM (
         current_window.window_start + make_interval(secs => $2::double precision) - clock_timestamp()
       ))))::integer AS retry_after_seconds
     FROM current_window
     WHERE NOT EXISTS (SELECT 1 FROM upserted)
     LIMIT 1`,
    [bucketKey, windowSeconds, maxHits]
  );

  const row = result.rows[0];
  if (!row) throw new Error("Rate-limit query returned no decision.");
  return {
    allowed: row.allowed,
    retryAfterSeconds: Math.max(1, Number(row.retry_after_seconds) || 1)
  };
}
