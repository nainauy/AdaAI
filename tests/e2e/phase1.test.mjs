import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = process.env.ADAAI_BASE_URL ?? "http://127.0.0.1:3000";
const origin = new URL(base).origin;
const healthUrl = process.env.ADAAI_API_HEALTH_URL ?? "http://127.0.0.1:4000/health";
const email = suffix => `qa+${randomUUID()}-${suffix}@example.test`;

async function waitForEndpoint(name, url, { attempts = 60, intervalMs = 2000 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "manual" });
      if (response.status < 500) return;
      lastError = new Error(`${name} returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error(`${name} did not become ready at ${url} after ${attempts} attempts: ${lastError?.cause?.message ?? lastError?.message ?? "unknown error"}`);
}

async function waitForApp() {
  await waitForEndpoint("API Gateway", healthUrl);
  await waitForEndpoint("Web application", base);
}

async function register(address) {
  const response = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email: address, password: "QA-password-123!", displayName: "QA User" })
  });
  const data = await response.json();
  assert.equal(response.status, 201, JSON.stringify(data));
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie, "registration should establish a session cookie");
  assert.match(response.headers.get("set-cookie"), /HttpOnly/i);
  return { cookie, user: data.user };
}
async function request(path, cookie, options = {}) {
  return fetch(`${base}${path}`, {
    ...options,
    headers: { origin, ...(options.body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...options.headers }
  });
}

test("Phase 1 account, chat persistence, tenant isolation, origin protection, and rate limiting E2E", { timeout: 240000 }, async () => {
  await waitForApp();

  const blockedRegistration = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://attacker.example" },
    body: JSON.stringify({ email: email("blocked"), password: "QA-password-123!", displayName: "Blocked" })
  });
  assert.equal(blockedRegistration.status, 403, "cross-origin registration must be rejected");

  const aEmail = email("a");
  const bEmail = email("b");
  const a = await register(aEmail);

  const duplicate = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email: aEmail, password: "QA-password-123!", displayName: "Duplicate" })
  });
  assert.equal(duplicate.status, 409, "duplicate email must be rejected");

  const me = await request("/api/v1/auth/me", a.cookie);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, aEmail);

  const unauthenticated = await request("/api/v1/conversations");
  assert.equal(unauthenticated.status, 401);

  const blockedChat = await request("/api/v1/chat/completions", a.cookie, {
    method: "POST",
    headers: { origin: "https://attacker.example" },
    body: JSON.stringify({ messages: [{ role: "user", content: "cross-origin attempt" }] })
  });
  assert.equal(blockedChat.status, 403, "cross-origin cookie-authenticated chat must be rejected");

  const chatA = await request("/api/v1/chat/completions", a.cookie, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "hello from account A" }] })
  });
  assert.equal(chatA.status, 200);
  const chatAData = await chatA.json();
  assert.match(chatAData.choices?.[0]?.message?.content ?? "", /QA mock response: hello from account A/);
  assert.ok(chatAData.conversationId, "chat should return persisted conversation id");

  const historyA = await request("/api/v1/conversations", a.cookie);
  assert.equal(historyA.status, 200);
  const conversationsA = (await historyA.json()).conversations;
  assert.ok(conversationsA.some(c => c.id === chatAData.conversationId));

  const messagesA = await request(`/api/v1/conversations/${chatAData.conversationId}/messages`, a.cookie);
  assert.equal(messagesA.status, 200);
  const messageRows = (await messagesA.json()).messages;
  assert.deepEqual(messageRows.map(m => m.role), ["user", "assistant"]);
  assert.equal(messageRows[0].content, "hello from account A");

  const b = await register(bEmail);
  const chatB = await request("/api/v1/chat/completions", b.cookie, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "private message from B" }] })
  });
  assert.equal(chatB.status, 200);
  const chatBData = await chatB.json();

  const bCannotReadA = await request(`/api/v1/conversations/${chatAData.conversationId}/messages`, b.cookie);
  assert.equal(bCannotReadA.status, 404, "cross-account conversation access must be hidden");

  const aCannotReadB = await request(`/api/v1/conversations/${chatBData.conversationId}/messages`, a.cookie);
  assert.equal(aCannotReadB.status, 404, "cross-account conversation access must be hidden");

  const aListAgain = await request("/api/v1/conversations", a.cookie);
  const aIds = (await aListAgain.json()).conversations.map(c => c.id);
  assert.ok(aIds.includes(chatAData.conversationId));
  assert.ok(!aIds.includes(chatBData.conversationId), "account A must not list account B conversations");

  for (let attempt = 0; attempt < 10; attempt++) {
    const failedLogin = await request("/api/v1/auth/login", undefined, {
      method: "POST",
      body: JSON.stringify({ email: aEmail, password: "incorrect-password" })
    });
    assert.equal(failedLogin.status, 401, `login attempt ${attempt + 1} should be rejected as invalid credentials`);
  }
  const throttledLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST",
    body: JSON.stringify({ email: aEmail, password: "QA-password-123!" })
  });
  assert.equal(throttledLogin.status, 429, "excessive login attempts for one account must be throttled");
  assert.ok(Number(throttledLogin.headers.get("retry-after")) > 0, "rate limit must provide Retry-After");

  const logout = await request("/api/v1/auth/logout", a.cookie, { method: "POST" });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0/i);
  const afterLogout = await request("/api/v1/conversations", a.cookie);
  assert.equal(afterLogout.status, 401, "cleared browser session must no longer authenticate");

  console.log("PASS: registration, duplicate rejection, authentication, origin protection, distributed login rate limit, mock chat, persistence, history, cross-account isolation, logout");
});
