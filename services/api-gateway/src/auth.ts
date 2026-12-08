import type { FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { pool } from "./db.js";
import { createSessionMetadata, type SessionMetadataInput } from "./session-metadata.js";

export type AuthUser = { id: string; email: string | null; displayName: string | null };
type SessionLookup = (tokenId: string, userId: string) => Promise<boolean>;

declare module "fastify" {
  interface FastifyRequest {
    authUser: AuthUser | null;
    authTokenId: string | null;
  }
}

const secretText = process.env.JWT_SECRET ?? "";
if (secretText.length < 32 || (process.env.NODE_ENV === "production" && (secretText === "local-development-secret-change-this-before-deploy" || secretText.startsWith("replace-with-")))) {
  throw new Error("JWT_SECRET must be a unique random secret of at least 32 characters; placeholder secrets are not allowed in production.");
}
const secret = new TextEncoder().encode(secretText);

async function signAccessToken(user: AuthUser, sessionId: string): Promise<string> {
  return new SignJWT({ email: user.email, name: user.displayName })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setJti(sessionId)
    .setIssuedAt()
    .setExpirationTime(process.env.JWT_ACCESS_EXPIRES_IN ?? "15m")
    .sign(secret);
}

export async function issueAccessTokenForSession(user: AuthUser, sessionId: string): Promise<string> {
  return signAccessToken(user, sessionId);
}

export async function issueToken(user: AuthUser, metadata: SessionMetadataInput = {}): Promise<string> {
  const tokenId = randomUUID();
  const token = await signAccessToken(user, tokenId);
  const sessionMetadata = createSessionMetadata(metadata);
  const sessionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  await pool.query(
    "INSERT INTO auth_sessions (id, user_id, expires_at, device_label, device_type, browser, ip_hash) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    [tokenId, user.id, sessionExpiresAt, sessionMetadata.deviceLabel, sessionMetadata.deviceType, sessionMetadata.browser, sessionMetadata.ipHash]
  );
  return token;
}

export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || typeof payload.jti !== "string" || payload.jti.length === 0) {
    throw new Error("Access token is missing its subject or session identifier.");
  }
  return payload;
}

const defaultSessionLookup: SessionLookup = async (tokenId, userId) => {
  const session = await pool.query(
    "SELECT s.id FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now() AND (u.auth_provider <> 'password' OR u.email_verified_at IS NOT NULL)",
    [tokenId, userId]
  );
  return Boolean(session.rowCount);
};

export async function authenticateWithSessionLookup(
  request: FastifyRequest,
  reply: FastifyReply,
  sessionLookup: SessionLookup
): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ") || header.length <= 7) {
    await reply.code(401).send({ error: { message: "Authentication required." } });
    return;
  }
  try {
    const payload = await verifyAccessToken(header.slice(7));
    const active = await sessionLookup(payload.jti!, payload.sub!);
    if (!active) throw new Error("Session is revoked or expired.");
    request.authTokenId = payload.jti!;
    request.authUser = {
      id: payload.sub!,
      email: typeof payload.email === "string" ? payload.email : null,
      displayName: typeof payload.name === "string" ? payload.name : null
    };
  } catch {
    await reply.code(401).send({ error: { message: "Invalid, expired, or revoked access token." } });
  }
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await authenticateWithSessionLookup(request, reply, defaultSessionLookup);
}
