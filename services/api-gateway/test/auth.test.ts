import test, { before } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import type { FastifyReply, FastifyRequest } from "fastify";

process.env.JWT_SECRET ??= "adaai-unit-test-secret-with-at-least-32-characters";

let authenticateWithSessionLookup: (typeof import("../src/auth.js"))["authenticateWithSessionLookup"];
before(async () => {
  ({ authenticateWithSessionLookup } = await import("../src/auth.js"));
});
const secret = new TextEncoder().encode(process.env.JWT_SECRET);

async function token(options: { sub?: string; jti?: string; expiresAt?: number } = {}): Promise<string> {
  let jwt = new SignJWT({ email: "qa@example.com", name: "QA User" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(options.expiresAt ?? Math.floor(Date.now() / 1000) + 300);
  if (options.sub !== undefined) jwt = jwt.setSubject(options.sub);
  else jwt = jwt.setSubject("user-123");
  if (options.jti !== undefined) jwt = jwt.setJti(options.jti);
  else jwt = jwt.setJti("session-123");
  return jwt.sign(secret);
}

function harness(authorization?: string) {
  const request = {
    headers: authorization === undefined ? {} : { authorization },
    authUser: null,
    authTokenId: null
  } as unknown as FastifyRequest;
  const reply = {
    statusCode: 200,
    body: undefined as unknown,
    code(status: number) { this.statusCode = status; return this; },
    send(body: unknown) { this.body = body; return this; }
  } as unknown as FastifyReply & { statusCode: number; body: unknown };
  return { request, reply };
}

test("authentication rejects a missing bearer token", async () => {
  const { request, reply } = harness();
  await authenticateWithSessionLookup(request, reply, async () => true);
  assert.equal((reply as typeof reply & { statusCode: number }).statusCode, 401);
});

test("authentication rejects an empty bearer token", async () => {
  const { request, reply } = harness("Bearer ");
  await authenticateWithSessionLookup(request, reply, async () => true);
  assert.equal((reply as typeof reply & { statusCode: number }).statusCode, 401);
});

test("authentication rejects malformed JWTs", async () => {
  const { request, reply } = harness("Bearer not.a.jwt");
  await authenticateWithSessionLookup(request, reply, async () => true);
  assert.equal((reply as typeof reply & { statusCode: number }).statusCode, 401);
});

test("authentication rejects expired JWTs", async () => {
  const expired = await token({ expiresAt: Math.floor(Date.now() / 1000) - 60 });
  const { request, reply } = harness(`Bearer ${expired}`);
  await authenticateWithSessionLookup(request, reply, async () => true);
  assert.equal((reply as typeof reply & { statusCode: number }).statusCode, 401);
});

test("authentication rejects tokens without a session identifier", async () => {
  const missingJti = await new SignJWT({ email: "qa@example.com" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user-123")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(secret);
  const { request, reply } = harness(`Bearer ${missingJti}`);
  await authenticateWithSessionLookup(request, reply, async () => true);
  assert.equal((reply as typeof reply & { statusCode: number }).statusCode, 401);
});

test("authentication rejects a valid JWT when its server-side session is revoked", async () => {
  const valid = await token();
  const { request, reply } = harness(`Bearer ${valid}`);
  await authenticateWithSessionLookup(request, reply, async () => false);
  assert.equal((reply as typeof reply & { statusCode: number }).statusCode, 401);
});

test("authentication attaches the user and session for an active token", async () => {
  const valid = await token();
  const { request, reply } = harness(`Bearer ${valid}`);
  await authenticateWithSessionLookup(request, reply, async (jti, sub) => jti === "session-123" && sub === "user-123");
  assert.equal((reply as typeof reply & { statusCode: number }).statusCode, 200);
  assert.equal(request.authTokenId, "session-123");
  assert.deepEqual(request.authUser, { id: "user-123", email: "qa@example.com", displayName: "QA User" });
});
