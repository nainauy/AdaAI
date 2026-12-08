import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pool } from "./db.js";

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const FAMILY_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newRawToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function createRefreshToken(userId: string, sessionId: string): Promise<string> {
  const raw = newRawToken();
  const now = Date.now();
  const familyExpiresAt = new Date(now + FAMILY_TTL_MS);
  await pool.query(
    "INSERT INTO auth_refresh_tokens (id, family_id, session_id, user_id, token_hash, expires_at, family_expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [randomUUID(), randomUUID(), sessionId, userId, hashToken(raw), new Date(Math.min(now + TOKEN_TTL_MS, familyExpiresAt.getTime())), familyExpiresAt]
  );
  return raw;
}

export type RefreshResult =
  | { status: "ok"; userId: string; sessionId: string; refreshToken: string }
  | { status: "invalid" | "reuse" };

export async function rotateRefreshToken(rawToken: string): Promise<RefreshResult> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(rawToken)) return { status: "invalid" };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT id, family_id, session_id, user_id, expires_at, family_expires_at, replaced_at, revoked_at FROM auth_refresh_tokens WHERE token_hash=$1 FOR UPDATE",
      [hashToken(rawToken)]
    );
    if (!found.rowCount) {
      await client.query("ROLLBACK");
      return { status: "invalid" };
    }
    const row = found.rows[0] as {
      id: string; family_id: string; session_id: string; user_id: string;
      expires_at: Date; family_expires_at: Date; replaced_at: Date | null; revoked_at: Date | null;
    };

    if (row.replaced_at) {
      await client.query("UPDATE auth_refresh_tokens SET revoked_at=COALESCE(revoked_at,now()) WHERE family_id=$1", [row.family_id]);
      await client.query("UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1", [row.session_id]);
      await client.query("COMMIT");
      return { status: "reuse" };
    }
    if (row.revoked_at || new Date(row.expires_at).getTime() <= Date.now() || new Date(row.family_expires_at).getTime() <= Date.now()) {
      await client.query("ROLLBACK");
      return { status: "invalid" };
    }

    const eligible = await client.query(
      "SELECT u.id FROM users u JOIN auth_sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.id=$2 AND s.revoked_at IS NULL AND s.expires_at>now() AND (u.auth_provider<>'password' OR u.email_verified_at IS NOT NULL) FOR UPDATE OF s",
      [row.user_id, row.session_id]
    );
    if (!eligible.rowCount) {
      await client.query("ROLLBACK");
      return { status: "invalid" };
    }

    const nextRaw = newRawToken();
    const now = Date.now();
    const nextExpiry = new Date(Math.min(now + TOKEN_TTL_MS, new Date(row.family_expires_at).getTime()));
    await client.query("UPDATE auth_refresh_tokens SET replaced_at=now() WHERE id=$1 AND replaced_at IS NULL", [row.id]);
    await client.query(
      "INSERT INTO auth_refresh_tokens (id,family_id,session_id,user_id,token_hash,expires_at,family_expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [randomUUID(), row.family_id, row.session_id, row.user_id, hashToken(nextRaw), nextExpiry, row.family_expires_at]
    );
    await client.query("COMMIT");
    return { status: "ok", userId: row.user_id, sessionId: row.session_id, refreshToken: nextRaw };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function revokeRefreshFamily(sessionId: string): Promise<void> {
  await pool.query("UPDATE auth_refresh_tokens SET revoked_at=COALESCE(revoked_at,now()) WHERE session_id=$1", [sessionId]);
}

export async function revokeRefreshToken(rawToken: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(rawToken)) return false;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query<{ family_id: string; session_id: string }>(
      "SELECT family_id, session_id FROM auth_refresh_tokens WHERE token_hash=$1 FOR UPDATE",
      [hashToken(rawToken)]
    );
    if (!found.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const { family_id, session_id } = found.rows[0]!;
    await client.query("UPDATE auth_refresh_tokens SET revoked_at=COALESCE(revoked_at,now()) WHERE family_id=$1", [family_id]);
    await client.query("UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1", [session_id]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
