import test from "node:test";
import assert from "node:assert/strict";
import { hasEntitlement } from "../src/subscriptions.js";

test("entitlement lookup grants only an explicit true result", async () => {
  const db = { query: async () => ({ rows: [{ enabled: true }] }) };
  assert.equal(await hasEntitlement(db, "user-1", "chat.access"), true);
});

test("entitlement lookup fails closed for missing, false, or malformed results", async () => {
  for (const rows of [[], [{ enabled: false }], [{ enabled: 1 as unknown as boolean }]]) {
    const db = { query: async () => ({ rows }) };
    assert.equal(await hasEntitlement(db, "user-1", "chat.access"), false);
  }
});

