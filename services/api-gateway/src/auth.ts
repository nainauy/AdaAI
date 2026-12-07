import type { FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { pool } from "./db.js";

export type AuthUser = { id: string; email: string | null; displayName: string | null };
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

export async function issueToken(user: AuthUser): Promise<string> {
  const tokenId = randomUUID();
  const token = await new SignJWT({ email: user.email, name: user.displayName })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setJti(tokenId)
    .setIssuedAt()
    .setExpirationTime(process.env.JWT_EXPIRES_IN ?? "7d")
    .sign(secret);
  const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
  if (typeof payload.exp !== "number") throw new Error("Access token must have an expiration.");
  await pool.query(
    "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ($1, $2, to_timestamp($3))",
    [tokenId, user.id, payload.exp]
  );
  return token;
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    await reply.code(401).send({ error: { message: "Authentication required." } });
    return;
  }
  try {
    const { payload } = await jwtVerify(header.slice(7), secret, { algorithms: ["HS256"] });
    if (!payload.sub || !payload.jti) throw new Error("Missing token subject or session identifier.");
    const session = await pool.query(
      "SELECT id FROM auth_sessions WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > now()",
      [payload.jti, payload.sub]
    );
    if (!session.rowCount) throw new Error("Session is revoked or expired.");
    request.authTokenId = payload.jti;
    request.authUser = {
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
      displayName: typeof payload.name === "string" ? payload.name : null
    };
  } catch {
    await reply.code(401).send({ error: { message: "Invalid, expired, or revoked access token." } });
  }
}
