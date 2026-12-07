import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";

export type EmailActionPurpose = "verify_email" | "password_reset";

export function createOpaqueEmailToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashEmailActionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Replaces outstanding tokens of the same purpose and stores only a SHA-256 hash. */
export async function issueEmailActionToken(
  client: PoolClient,
  userId: string,
  purpose: EmailActionPurpose,
  lifetimeSeconds: number
): Promise<string> {
  if (!userId || !Number.isInteger(lifetimeSeconds) || lifetimeSeconds < 60 || lifetimeSeconds > 7 * 24 * 60 * 60) {
    throw new Error("Invalid email action token configuration.");
  }
  const token = createOpaqueEmailToken();
  const tokenHash = hashEmailActionToken(token);
  await client.query(
    "UPDATE email_action_tokens SET consumed_at = now() WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL",
    [userId, purpose]
  );
  await client.query(
    "INSERT INTO email_action_tokens(user_id, purpose, token_hash, expires_at) VALUES($1, $2, $3, now() + make_interval(secs => $4::double precision))",
    [userId, purpose, tokenHash, lifetimeSeconds]
  );
  return token;
}

/** Atomically consumes a valid token. A token can succeed only once. */
export async function consumeEmailActionToken(
  client: PoolClient,
  token: string,
  purpose: EmailActionPurpose
): Promise<string | null> {
  if (typeof token !== "string" || token.length < 32 || token.length > 128) return null;
  const result = await client.query<{ user_id: string }>(
    "UPDATE email_action_tokens SET consumed_at = now() WHERE token_hash = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now() RETURNING user_id",
    [hashEmailActionToken(token), purpose]
  );
  return result.rows[0]?.user_id ?? null;
}
