import type { FastifyReply, FastifyRequest } from "fastify";
import { SignJWT, jwtVerify } from "jose";
export type AuthUser = { id: string; email: string | null; displayName: string | null };
declare module "fastify" { interface FastifyRequest { authUser: AuthUser | null } }
const secretText = process.env.JWT_SECRET ?? "";
if (secretText.length < 32 || (process.env.NODE_ENV === "production" && (secretText === "local-development-secret-change-this-before-deploy" || secretText.startsWith("replace-with-")))) throw new Error("JWT_SECRET must be a unique random secret of at least 32 characters; placeholder secrets are not allowed in production.");
const secret = new TextEncoder().encode(secretText);
export async function issueToken(user: AuthUser): Promise<string> {
 return new SignJWT({ email: user.email, name: user.displayName }).setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setIssuedAt().setExpirationTime(process.env.JWT_EXPIRES_IN ?? "7d").sign(secret);
}
export async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
 const header = request.headers.authorization;
 if (!header?.startsWith("Bearer ")) { await reply.code(401).send({ error: { message: "Authentication required." } }); return; }
 try { const { payload } = await jwtVerify(header.slice(7), secret, { algorithms: ["HS256"] }); if (!payload.sub) throw new Error("Missing subject"); request.authUser = { id: payload.sub, email: typeof payload.email === "string" ? payload.email : null, displayName: typeof payload.name === "string" ? payload.name : null }; }
 catch { await reply.code(401).send({ error: { message: "Invalid or expired access token." } }); }
}
