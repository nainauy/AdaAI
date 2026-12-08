import test from "node:test";
import assert from "node:assert/strict";
import { createResendEmailSender } from "../src/email-delivery.js";

const message = { to: "qa@example.test", subject: "Verify your email", html: "<p>Verify</p>", text: "Verify" };

test("Resend adapter sends a transactional email without exposing the API key", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const send = createResendEmailSender({
    apiKey: "test-secret",
    from: "AdaAI <no-reply@example.test>",
    fetcher: async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return new Response("{}", { status: 200 });
    }
  });
  await send(message);
  assert.equal(requestUrl, "https://api.resend.com/emails");
  assert.equal(requestInit?.method, "POST");
  const headers = requestInit?.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer test-secret");
  assert.deepEqual(JSON.parse(String(requestInit?.body)), {
    from: "AdaAI <no-reply@example.test>",
    to: ["qa@example.test"],
    subject: message.subject,
    html: message.html,
    text: message.text
  });
});

test("Resend adapter rejects incomplete configuration and messages", async () => {
  assert.throws(() => createResendEmailSender({ apiKey: "", from: "AdaAI <no-reply@example.test>" }), /RESEND_API_KEY/);
  const send = createResendEmailSender({ apiKey: "test-secret", from: "AdaAI <no-reply@example.test>" });
  await assert.rejects(() => send({ ...message, to: "" }), /missing a required field/);
});

test("Resend adapter reports provider errors without leaking response content", async () => {
  const send = createResendEmailSender({
    apiKey: "test-secret",
    from: "AdaAI <no-reply@example.test>",
    fetcher: async () => new Response("private provider response", { status: 503 })
  });
  await assert.rejects(() => send(message), /HTTP 503/);
});

test("Resend adapter converts network failures into a safe error", async () => {
  const send = createResendEmailSender({
    apiKey: "test-secret",
    from: "AdaAI <no-reply@example.test>",
    fetcher: async () => { throw new Error("private network detail"); }
  });
  await assert.rejects(() => send(message), /provider is unavailable/);
});

test("Resend adapter retries transient failures with the same idempotency key", async () => {
  let calls = 0;
  const keys: string[] = [];
  const send = createResendEmailSender({ apiKey: "test-secret", from: "AdaAI <no-reply@example.test>", maxRetries: 2, retryDelayMs: 0,
    fetcher: async (_input, init) => {
      calls += 1;
      keys.push((init?.headers as Record<string, string>)["Idempotency-Key"]);
      return calls === 1 ? new Response("temporary", { status: 503 }) : new Response("{}", { status: 200 });
    }
  });
  await send(message);
  assert.equal(calls, 2);
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
});

test("Resend adapter does not retry permanent client errors", async () => {
  let calls = 0;
  const send = createResendEmailSender({ apiKey: "test-secret", from: "AdaAI <no-reply@example.test>", maxRetries: 3, retryDelayMs: 0,
    fetcher: async () => { calls += 1; return new Response("invalid", { status: 400 }); }
  });
  await assert.rejects(() => send(message), /HTTP 400/);
  assert.equal(calls, 1);
});

test("Resend adapter stops after the configured retry limit", async () => {
  let calls = 0;
  const send = createResendEmailSender({ apiKey: "test-secret", from: "AdaAI <no-reply@example.test>", maxRetries: 2, retryDelayMs: 0,
    fetcher: async () => { calls += 1; return new Response("unavailable", { status: 503 }); }
  });
  await assert.rejects(() => send(message), /HTTP 503/);
  assert.equal(calls, 3);
});

test("Resend adapter retries rate limiting responses", async () => {
  let calls = 0;
  const send = createResendEmailSender({ apiKey: "test-secret", from: "AdaAI <no-reply@example.test>", maxRetries: 1, retryDelayMs: 0,
    fetcher: async () => { calls += 1; return calls === 1 ? new Response("slow down", { status: 429 }) : new Response("{}", { status: 200 }); }
  });
  await send(message);
  assert.equal(calls, 2);
});