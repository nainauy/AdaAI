import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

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

function markEmailVerifiedForE2E(address) {
  const escaped = address.replace(/'/g, "''");
  execFileSync("docker", [
    "compose", "-f", "docker-compose.yml", "-f", "docker-compose.qa.yml",
    "exec", "-T", "postgres", "psql", "-U", "adaai", "-d", "adaai",
    "-v", "ON_ERROR_STOP=1", "-c",
    `UPDATE users SET email_verified_at=now() WHERE lower(email)=lower('${escaped}')`
  ], { stdio: "pipe" });
}
async function register(address) {
  const response = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email: address, password: "QA-password-123!", displayName: "QA User" })
  });
  const data = await response.json();
  assert.equal(response.status, 201, JSON.stringify(data));
  assert.equal(data.emailVerificationPending, true);
  assert.equal(response.headers.get("set-cookie"), null, "registration must not establish an authenticated session");

  const blockedLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST", body: JSON.stringify({ email: address, password: "QA-password-123!" })
  });
  assert.equal(blockedLogin.status, 403, "unverified accounts must not sign in");
  assert.equal((await blockedLogin.json()).error.code, "EMAIL_VERIFICATION_REQUIRED");
  assert.equal(blockedLogin.headers.get("set-cookie"), null, "unverified login must not issue a session cookie");

  // The isolated QA database marks the account verified to continue downstream authenticated E2E coverage.
  markEmailVerifiedForE2E(address);
  const verifiedLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST", body: JSON.stringify({ email: address, password: "QA-password-123!" })
  });
  assert.equal(verifiedLogin.status, 200);
  const cookie = verifiedLogin.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie, "verified login should establish a session cookie");
  assert.match(verifiedLogin.headers.get("set-cookie"), /HttpOnly/i);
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

  const unknownEmail = email("unknown");
  const forgotUnknown = await request("/api/v1/auth/forgot-password", undefined, {
    method: "POST", body: JSON.stringify({ email: unknownEmail })
  });
  assert.equal(forgotUnknown.status, 202, "password recovery must not reveal whether an email exists");
  const resendUnknown = await request("/api/v1/auth/resend-verification", undefined, {
    method: "POST", body: JSON.stringify({ email: unknownEmail })
  });
  assert.equal(resendUnknown.status, 202, "verification resend must not reveal whether an email exists");
  const genericForgot = await forgotUnknown.json();
  const genericResend = await resendUnknown.json();
  assert.equal(genericForgot.message, genericResend.message);
  const invalidVerify = await request("/api/v1/auth/verify-email", undefined, {
    method: "POST", body: JSON.stringify({ token: "invalid-email-action-token" })
  });
  assert.equal(invalidVerify.status, 400);
  const invalidReset = await request("/api/v1/auth/reset-password", undefined, {
    method: "POST", body: JSON.stringify({ token: "invalid-email-action-token", password: "New-QA-password-123!" })
  });
  assert.equal(invalidReset.status, 400);

  const duplicate = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email: aEmail, password: "QA-password-123!", displayName: "Duplicate" })
  });
  assert.equal(duplicate.status, 409, "duplicate email must be rejected");

  const me = await request("/api/v1/auth/me", a.cookie);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, aEmail);

  // Open a second browser session and verify the session-management BFF contract.
  const secondLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST",
    body: JSON.stringify({ email: aEmail, password: "QA-password-123!" })
  });
  assert.equal(secondLogin.status, 200);
  const secondCookie = secondLogin.headers.get("set-cookie")?.split(";")[0];
  assert.ok(secondCookie, "login should establish a second HttpOnly session cookie");
  assert.match(secondLogin.headers.get("set-cookie"), /HttpOnly/i);

  const sessionsResponse = await request("/api/v1/auth/sessions", secondCookie);
  assert.equal(sessionsResponse.status, 200);
  const sessions = (await sessionsResponse.json()).sessions;
  assert.ok(Array.isArray(sessions));
  assert.ok(sessions.length >= 2, "both browser sessions should be listed");
  const currentSession = sessions.find(session => session.is_current === true);
  const previousSession = sessions.find(session => session.id !== currentSession?.id);
  assert.ok(currentSession, "the active browser session should be marked current");
  assert.ok(previousSession, "the previous browser session should remain visible");
  for (const session of [currentSession, previousSession]) {
    assert.equal(typeof session.device_label, "string");
    assert.equal(typeof session.device_type, "string");
    assert.ok(session.browser === null || typeof session.browser === "string", "browser may be null when the client User-Agent is unrecognized");
    assert.ok(session.created_at);
    assert.ok(session.expires_at);
    assert.equal("ip" in session, false, "raw IP must never be exposed");
    assert.equal("user_agent" in session, false, "raw User-Agent must never be exposed");
  }

  const revokedSession = await request(`/api/v1/auth/sessions/${previousSession.id}`, secondCookie, { method: "DELETE" });
  assert.equal(revokedSession.status, 200);
  assert.equal((await revokedSession.json()).revokedSessionId, previousSession.id);
  const previousSessionAuth = await request("/api/v1/auth/me", a.cookie);
  assert.equal(previousSessionAuth.status, 401, "revoking one device must invalidate its token");
  const currentSessionAuth = await request("/api/v1/auth/me", secondCookie);
  assert.equal(currentSessionAuth.status, 200, "revoking another device must preserve the current session");

  const unauthenticated = await request("/api/v1/conversations");
  assert.equal(unauthenticated.status, 401);

  const blockedChat = await request("/api/v1/chat/completions", secondCookie, {
    method: "POST",
    headers: { origin: "https://attacker.example" },
    body: JSON.stringify({ messages: [{ role: "user", content: "cross-origin attempt" }] })
  });
  assert.equal(blockedChat.status, 403, "cross-origin cookie-authenticated chat must be rejected");

  const chatA = await request("/api/v1/chat/completions", secondCookie, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "hello from account A" }] })
  });
  assert.equal(chatA.status, 200);
  const chatAData = await chatA.json();
  assert.match(chatAData.choices?.[0]?.message?.content ?? "", /QA mock response: hello from account A/);
  assert.ok(chatAData.conversationId, "chat should return persisted conversation id");

  for (const usageCase of ["usage-missing", "usage-malformed"]) {
    const result = await request("/api/v1/chat/completions", secondCookie, {
      method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: usageCase }] })
    });
    assert.equal(result.status, 200);
  }
  const failedUsageResponse = await request("/api/v1/chat/completions", secondCookie, {
    method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "usage-provider-error" }] })
  });
  assert.equal(failedUsageResponse.status, 503);

  const usageAResponse = await request("/api/v1/usage?limit=100", secondCookie);
  assert.equal(usageAResponse.status, 200);
  const usageA = await usageAResponse.json();
  assert.equal(usageA.summary.request_count, 4);
  assert.equal(Number(usageA.summary.total_tokens), 2);
  assert.equal(usageA.records.length, 4);
  const reportedUsage = usageA.records.find(record => record.assistant_message_id && Number(record.total_tokens) === 2);
  assert.equal(reportedUsage?.provider, "qa-mock");
  assert.equal(reportedUsage?.model, "adaai-qa-mock");
  assert.equal(reportedUsage?.request_id, "chatcmpl-adaai-qa");
  assert.equal(reportedUsage?.outcome, "completed");
  assert.equal("estimated_cost" in (reportedUsage ?? {}), false, "internal cost estimates are not exposed through the user usage API");
  assert.ok(reportedUsage?.latency_ms >= 0);
  assert.equal(usageA.records.filter(record => record.outcome === "completed" && record.total_tokens === null).length, 2, "missing or malformed provider usage is retained as unknown, never fabricated");
  assert.ok(usageA.records.some(record => record.outcome === "failed"), "failed provider responses are audited without counting tokens");
  const usagePage = await (await request("/api/v1/usage?limit=1&offset=1", secondCookie)).json();
  assert.equal(usagePage.records.length, 1, "usage records support bounded pagination");
  const futureUsage = await (await request("/api/v1/usage?from=2099-01-01T00:00:00.000Z", secondCookie)).json();
  assert.equal(futureUsage.summary.request_count, 0, "usage summaries honor date range filters");
  assert.equal((await request("/api/v1/usage?limit=101", secondCookie)).status, 400, "usage page size is bounded");

  const historyA = await request("/api/v1/conversations", secondCookie);
  assert.equal(historyA.status, 200);
  const conversationsA = (await historyA.json()).conversations;
  assert.ok(conversationsA.some(c => c.id === chatAData.conversationId));
  const titleSearch = await request("/api/v1/conversations?q=hello%20from%20account%20A", secondCookie);
  assert.ok((await titleSearch.json()).conversations.some(c => c.id === chatAData.conversationId), "conversation search matches titles");
  const messageSearch = await request("/api/v1/conversations?q=QA%20mock%20response%3A%20hello%20from%20account%20A", secondCookie);
  assert.ok((await messageSearch.json()).conversations.some(c => c.id === chatAData.conversationId), "conversation search matches message content");
  const literalWildcardSearch = await request("/api/v1/conversations?q=%25", secondCookie);
  assert.equal((await literalWildcardSearch.json()).conversations.length, 0, "search treats wildcard characters literally");
  const invalidConversationSearch = await request(`/api/v1/conversations?q=${"x".repeat(201)}`, secondCookie);
  assert.equal(invalidConversationSearch.status, 400, "conversation search input is bounded");
  const malformedConversationId = await request("/api/v1/conversations/not-a-uuid", secondCookie, {
    method: "PATCH", body: JSON.stringify({ isPinned: true })
  });
  assert.equal(malformedConversationId.status, 400, "conversation IDs are validated before querying PostgreSQL");

  const pinAndRename = await request(`/api/v1/conversations/${chatAData.conversationId}`, secondCookie, {
    method: "PATCH", body: JSON.stringify({ isPinned: true, title: "Pinned account A chat" })
  });
  assert.equal(pinAndRename.status, 200);
  assert.equal((await pinAndRename.json()).conversation.is_pinned, true);
  const pinnedList = (await (await request("/api/v1/conversations", secondCookie)).json()).conversations;
  assert.equal(pinnedList[0]?.id, chatAData.conversationId, "pinned conversations sort before recent conversations");
  const archive = await request(`/api/v1/conversations/${chatAData.conversationId}`, secondCookie, {
    method: "PATCH", body: JSON.stringify({ archived: true })
  });
  assert.equal(archive.status, 200);
  assert.ok(!(await (await request("/api/v1/conversations", secondCookie)).json()).conversations.some(c => c.id === chatAData.conversationId));
  const archivedSearch = await request("/api/v1/conversations?scope=archived&q=Pinned%20account%20A%20chat", secondCookie);
  assert.ok((await archivedSearch.json()).conversations.some(c => c.id === chatAData.conversationId));
  const restore = await request(`/api/v1/conversations/${chatAData.conversationId}`, secondCookie, {
    method: "PATCH", body: JSON.stringify({ archived: false })
  });
  assert.equal(restore.status, 200);

  const messagesA = await request(`/api/v1/conversations/${chatAData.conversationId}/messages`, secondCookie);
  assert.equal(messagesA.status, 200);
  const messageRows = (await messagesA.json()).messages;
  assert.deepEqual(messageRows.map(m => m.role), ["user", "assistant"]);
  assert.equal(messageRows[0].content, "hello from account A");

  const streamResponse = await request("/api/v1/chat/completions/stream", secondCookie, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "hello streamed" }] })
  });
  assert.equal(streamResponse.status, 200);
  assert.match(streamResponse.headers.get("content-type") ?? "", /text\/event-stream/i);
  const streamText = await streamResponse.text();
  const streamedContent = streamText.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).filter(data => data && data !== "[DONE]").map(data => {
    try { return JSON.parse(data).choices?.[0]?.delta?.content ?? ""; } catch { return ""; }
  }).join("");
  assert.equal(streamedContent, "QA mock response: hello streamed");
  assert.match(streamText, /data: \[DONE\]/);
  assert.match(streamText, /chatcmpl-adaai-stream-qa/, "provider usage metadata remains in the terminal SSE usage frame");
  const conversationEvent = streamText.split(/\r?\n/).find(line => line.startsWith("data:") && line.includes("conversationId"));
  assert.ok(conversationEvent, "completed stream must include its persisted conversation ID");
  const streamedConversationId = JSON.parse(conversationEvent.slice(5).trim()).conversationId;
  assert.ok(streamedConversationId);
  const streamedMessagesResponse = await request(`/api/v1/conversations/${streamedConversationId}/messages`, secondCookie);
  assert.equal(streamedMessagesResponse.status, 200);
  assert.deepEqual((await streamedMessagesResponse.json()).messages.map(message => message.role), ["user", "assistant"]);
  const usageAfterStream = await (await request("/api/v1/usage?limit=100", secondCookie)).json();
  assert.equal(usageAfterStream.summary.request_count, 5);
  assert.equal(Number(usageAfterStream.summary.total_tokens), 7);
  assert.ok(usageAfterStream.records.some(record => record.request_id === "chatcmpl-adaai-stream-qa" && Number(record.total_tokens) === 5));

  const beforeCancelledStream = await request("/api/v1/conversations", secondCookie);
  const beforeCancelledCount = (await beforeCancelledStream.json()).conversations.length;
  const streamAbort = new AbortController();
  const cancelledStream = await fetch(`${base}/api/v1/chat/completions/stream`, {
    method: "POST",
    headers: { origin, cookie: secondCookie, "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "cancel-stream" }] }),
    signal: streamAbort.signal
  });
  assert.equal(cancelledStream.status, 200);
  const cancelledReader = cancelledStream.body.getReader();
  const firstStreamPart = await cancelledReader.read();
  assert.equal(firstStreamPart.done, false, "stream should deliver a chunk before cancellation");
  streamAbort.abort();
  await cancelledReader.read().catch(() => {});
  await new Promise(resolve => setTimeout(resolve, 150));
  const afterCancelledStream = await request("/api/v1/conversations", secondCookie);
  assert.equal((await afterCancelledStream.json()).conversations.length, beforeCancelledCount, "cancelled streams must not persist partial conversations");
  const usageAfterCancel = await (await request("/api/v1/usage?limit=100", secondCookie)).json();
  assert.ok(usageAfterCancel.records.some(record => record.outcome === "aborted"), "cancelled generations are audited as aborted, not completed usage");

  const b = await register(bEmail);
  const chatB = await request("/api/v1/chat/completions", b.cookie, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "private message from B" }] })
  });
  assert.equal(chatB.status, 200);
  const chatBData = await chatB.json();

  const bCannotReadA = await request(`/api/v1/conversations/${chatAData.conversationId}/messages`, b.cookie);
  assert.equal(bCannotReadA.status, 404, "cross-account conversation access must be hidden");
  const bCannotUpdateA = await request(`/api/v1/conversations/${chatAData.conversationId}`, b.cookie, {
    method: "PATCH", body: JSON.stringify({ title: "Cross-account overwrite" })
  });
  assert.equal(bCannotUpdateA.status, 404, "cross-account conversation updates must be hidden");
  const usageBResponse = await request("/api/v1/usage", b.cookie);
  assert.equal(usageBResponse.status, 200);
  const usageB = await usageBResponse.json();
  assert.equal(usageB.summary.request_count, 1);
  assert.ok(usageB.records.every(record => record.conversation_id === chatBData.conversationId), "usage records must be scoped to the authenticated account");

  const aCannotReadB = await request(`/api/v1/conversations/${chatBData.conversationId}/messages`, secondCookie);
  assert.equal(aCannotReadB.status, 404, "cross-account conversation access must be hidden");

  const aListAgain = await request("/api/v1/conversations", secondCookie);
  const aIds = (await aListAgain.json()).conversations.map(c => c.id);
  assert.ok(aIds.includes(chatAData.conversationId));
  assert.ok(!aIds.includes(chatBData.conversationId), "account A must not list account B conversations");

  // Registration's blocked unverified login, verified login, and second-device login have already consumed three account attempts.
  // Seven invalid-password attempts bring the account bucket to its 10-attempt limit; the next request must be throttled.
  for (let attempt = 0; attempt < 7; attempt++) {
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

  const logout = await request("/api/v1/auth/logout", secondCookie, { method: "POST" });
  assert.equal(logout.status, 200);
  const afterLogout = await request("/api/v1/conversations", secondCookie);
  assert.equal(afterLogout.status, 401, "logged-out browser session must no longer authenticate");

  // Revoke-all must revoke every remaining session and clear the browser cookie.
  const revokeAllLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST",
    body: JSON.stringify({ email: bEmail, password: "QA-password-123!" })
  });
  assert.equal(revokeAllLogin.status, 200);
  const bCookie = revokeAllLogin.headers.get("set-cookie")?.split(";")[0];
  assert.ok(bCookie);
  const revokeAll = await request("/api/v1/auth/sessions/revoke-all", bCookie, { method: "POST" });
  assert.equal(revokeAll.status, 200);
  assert.ok((await revokeAll.json()).revokedCount >= 1);
  assert.match(revokeAll.headers.get("set-cookie") ?? "", /Max-Age=0/i);
  const afterRevokeAll = await request("/api/v1/auth/me", bCookie);
  assert.equal(afterRevokeAll.status, 401, "revoke-all must invalidate the current session");


  // Refresh-token rotation and reuse detection: use a dedicated account so family revocation
  // does not interfere with the session-management scenarios above.
  const cEmail = email("refresh");
  await register(cEmail);
  const cLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST", body: JSON.stringify({ email: cEmail, password: "QA-password-123!" })
  });
  assert.equal(cLogin.status, 200);
  const oldCookieHeader = cLogin.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  assert.match(oldCookieHeader, /adaai_access_token=/);
  assert.match(oldCookieHeader, /adaai_refresh_token=/);
  const firstRefresh = await request("/api/v1/auth/refresh", oldCookieHeader, { method: "POST" });
  assert.equal(firstRefresh.status, 200, "valid refresh token should rotate successfully");
  const newCookieHeader = firstRefresh.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  assert.match(newCookieHeader, /adaai_access_token=/);
  assert.match(newCookieHeader, /adaai_refresh_token=/);
  assert.notEqual(
    newCookieHeader.match(/adaai_refresh_token=([^;]+)/)?.[1],
    oldCookieHeader.match(/adaai_refresh_token=([^;]+)/)?.[1],
    "refresh token must rotate on every successful refresh"
  );
  const replay = await request("/api/v1/auth/refresh", oldCookieHeader, { method: "POST" });
  assert.equal(replay.status, 401, "replaying a rotated refresh token must be rejected");
  assert.equal((await replay.json()).error.code, "REFRESH_TOKEN_REUSE_DETECTED");
  const revokedFamilyAccess = await request("/api/v1/auth/me", newCookieHeader);
  assert.equal(revokedFamilyAccess.status, 401, "refresh-token reuse must revoke the associated session family");

  // Concurrent use of the same refresh token must have exactly one rotation winner.
  // The losing request is treated as reuse and revokes the family (strict replay policy).
  const dEmail = email("refresh-concurrent");
  await register(dEmail);
  const dLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST", body: JSON.stringify({ email: dEmail, password: "QA-password-123!" })
  });
  assert.equal(dLogin.status, 200);
  const concurrentCookie = dLogin.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const concurrentResults = await Promise.all([
    request("/api/v1/auth/refresh", concurrentCookie, { method: "POST" }),
    request("/api/v1/auth/refresh", concurrentCookie, { method: "POST" })
  ]);
  const concurrentStatuses = concurrentResults.map(response => response.status).sort();
  assert.deepEqual(concurrentStatuses, [200, 401], "parallel refresh requests must produce exactly one winner and one reuse rejection");
  const concurrentRejected = concurrentResults.find(response => response.status === 401);
  assert.equal((await concurrentRejected.json()).error.code, "REFRESH_TOKEN_REUSE_DETECTED");
  const concurrentSuccess = concurrentResults.find(response => response.status === 200);
  const concurrentNewCookies = concurrentSuccess.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const concurrentSessionCheck = await request("/api/v1/auth/me", concurrentNewCookies);
  assert.equal(concurrentSessionCheck.status, 401, "strict concurrent-reuse detection must revoke the session family");

  // Logout must revoke a refresh family even after the short-lived access token has expired.
  const eEmail = email("logout-expired-access");
  await register(eEmail);
  const eLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST", body: JSON.stringify({ email: eEmail, password: "QA-password-123!" })
  });
  assert.equal(eLogin.status, 200);
  const eCookies = eLogin.headers.getSetCookie().map(value => value.split(";")[0]);
  const eRefreshCookie = eCookies.find(value => value.startsWith("adaai_refresh_token="));
  assert.ok(eRefreshCookie, "login must issue a refresh cookie");
  const expiredAccessLogout = await fetch(`${base}/api/v1/auth/logout`, {
    method: "POST",
    headers: { origin, cookie: `adaai_access_token=expired-or-invalid; ${eRefreshCookie}` }
  });
  assert.equal(expiredAccessLogout.status, 200, "logout should revoke via refresh token when access token is expired");
  assert.match(expiredAccessLogout.headers.get("set-cookie") ?? "", /adaai_refresh_token=.*Max-Age=0/i);
  const refreshAfterLogout = await request("/api/v1/auth/refresh", eRefreshCookie, { method: "POST" });
  assert.equal(refreshAfterLogout.status, 401, "logout must revoke the refresh family even without a valid access token");

  // Account export and self-service deletion require a re-authenticated password.
  const fEmail = email("privacy-controls");
  const f = await register(fEmail);
  const fChat = await request("/api/v1/chat/completions", f.cookie, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "privacy-export-check" }] })
  });
  assert.equal(fChat.status, 200);
  const fChatData = await fChat.json();
  const exportResponse = await request("/api/v1/account/export", f.cookie);
  assert.equal(exportResponse.status, 200);
  assert.match(exportResponse.headers.get("cache-control") ?? "", /no-store/i);
  assert.match(exportResponse.headers.get("content-disposition") ?? "", /attachment/i);
  const exported = await exportResponse.json();
  assert.equal(exported.user.email, fEmail);
  assert.ok(exported.conversations.some(conversation =>
    conversation.id === fChatData.conversationId &&
    conversation.messages.some(message => message.content === "privacy-export-check")
  ), "data export should include the user's persisted chat");

  const refusedDeletion = await request("/api/v1/account", f.cookie, {
    method: "DELETE",
    body: JSON.stringify({ password: "Wrong-password-123!" })
  });
  assert.equal(refusedDeletion.status, 401, "account deletion must require the current password");
  assert.equal((await request("/api/v1/auth/me", f.cookie)).status, 200, "failed confirmation must leave the account active");

  const deletedAccount = await request("/api/v1/account", f.cookie, {
    method: "DELETE",
    body: JSON.stringify({ password: "QA-password-123!" })
  });
  assert.equal(deletedAccount.status, 200);
  assert.match(deletedAccount.headers.get("set-cookie") ?? "", /adaai_access_token=.*Max-Age=0/i);
  assert.match(deletedAccount.headers.get("set-cookie") ?? "", /adaai_refresh_token=.*Max-Age=0/i);
  assert.equal((await request("/api/v1/auth/me", f.cookie)).status, 401, "deleting an account must revoke its active session");
  const deletedLogin = await request("/api/v1/auth/login", undefined, {
    method: "POST",
    body: JSON.stringify({ email: fEmail, password: "QA-password-123!" })
  });
  assert.equal(deletedLogin.status, 401, "deleted account credentials must no longer authenticate");

  console.log("PASS: registration, export/delete, duplicate rejection, authentication, origin protection, distributed login rate limit, mock chat, persistence, history, cross-account isolation, logout");
});



