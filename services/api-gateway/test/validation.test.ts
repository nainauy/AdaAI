import test from "node:test";
import assert from "node:assert/strict";
import { parseRegisterInput, parseLoginInput, parseConversationTitle, parseChatInput, parseSessionId } from "../src/validation.js";

test("session ID accepts UUIDs and rejects malformed values", () => {
  const id = "9d3a9d15-3aef-4cc4-a8d0-49c35e8d4e11";
  assert.equal(parseSessionId(id), id);
  assert.equal(parseSessionId("not-a-uuid"), null);
  assert.equal(parseSessionId(""), null);
  assert.equal(parseSessionId(null), null);
  assert.equal(parseSessionId(42), null);
});
test("registration accepts normalized valid credentials", () => {
  assert.deepEqual(parseRegisterInput({ email: "  Ada@Example.com ", password: "long-enough-password", displayName: " Ada " }), { email: "ada@example.com", password: "long-enough-password", displayName: "Ada" });
});
test("registration rejects malformed field types, invalid email and weak passwords", () => {
  assert.equal(parseRegisterInput({ email: 42, password: "long-enough-password" }), null);
  assert.equal(parseRegisterInput({ email: "not-an-email", password: "long-enough-password" }), null);
  assert.equal(parseRegisterInput({ email: "a@example.com", password: "short" }), null);
  assert.equal(parseRegisterInput({ email: "a@example.com", password: "long-enough-password", displayName: {} }), null);
});
test("login rejects malformed input without throwing", () => {
  assert.equal(parseLoginInput({ email: 42, password: "secret" }), null);
  assert.equal(parseLoginInput(null), null);
  assert.equal(parseLoginInput({ email: "a@example.com", password: "secret" })?.email, "a@example.com");
});
test("conversation title is defaulted and bounded", () => {
  assert.equal(parseConversationTitle(undefined), "New conversation");
  assert.equal(parseConversationTitle({ title: "  Hello " }), "Hello");
  assert.equal(parseConversationTitle({ title: "x".repeat(201) }), null);
  assert.equal(parseConversationTitle({ title: 9 }), null);
});
test("chat rejects malformed, oversized, user-less and invalid conversation requests", () => {
  assert.equal(parseChatInput({ messages: [] }), null);
  assert.equal(parseChatInput({ messages: [{ role: "user", content: "x".repeat(20001) }] }), null);
  assert.equal(parseChatInput({ messages: [{ role: "tool", content: "x" }] }), null);
  assert.equal(parseChatInput({ conversationId: "not-a-uuid", messages: [{ role: "user", content: "x" }] }), null);
  assert.equal(parseChatInput({ messages: [{ role: "assistant", content: "x" }] }), null);
});
test("chat accepts a bounded conversation with a user message", () => {
  const id = "9d3a9d15-3aef-4cc4-a8d0-49c35e8d4e11";
  assert.deepEqual(parseChatInput({ conversationId: id, messages: [{ role: "user", content: "Hello" }] }), { conversationId: id, messages: [{ role: "user", content: "Hello" }] });
});
test("chat enforces a 50,000-character total prompt cap across messages", () => {
  const withinLimit = parseChatInput({ messages: [
    { role: "user", content: "x".repeat(20000) },
    { role: "assistant", content: "x".repeat(20000) },
    { role: "user", content: "x".repeat(10000) }
  ] });
  assert.ok(withinLimit);
  assert.equal(parseChatInput({ messages: [
    { role: "user", content: "x".repeat(20000) },
    { role: "assistant", content: "x".repeat(20000) },
    { role: "user", content: "x".repeat(10001) }
  ] }), null);
});
