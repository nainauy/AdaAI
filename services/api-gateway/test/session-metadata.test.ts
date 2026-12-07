import test from "node:test";
import assert from "node:assert/strict";
import { createSessionMetadata } from "../src/session-metadata.js";

process.env.SESSION_METADATA_HASH_SECRET ??= "session-metadata-test-secret";

test("session metadata identifies mobile browser and platform without raw identifiers", () => {
 const value = createSessionMetadata({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120.0 Mobile Safari/537.36", ip: "203.0.113.10" });
 assert.equal(value.deviceType, "mobile"); assert.equal(value.browser, "Chrome"); assert.equal(value.deviceLabel, "Chrome on Android");
 assert.match(value.ipHash ?? "", /^[a-f0-9]{64}$/); assert.equal(JSON.stringify(value).includes("203.0.113.10"), false);
});
test("session metadata identifies Edge and desktop platform", () => {
 const value = createSessionMetadata({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36 Edg/120.0" });
 assert.equal(value.browser, "Edge"); assert.equal(value.deviceType, "desktop"); assert.equal(value.deviceLabel, "Edge on Windows"); assert.equal(value.ipHash, null);
});
test("session metadata handles missing user-agent and IP", () => {
 assert.deepEqual(createSessionMetadata({ userAgent: ["", "ignored"], ip: "" }), { deviceLabel: "Unknown device", deviceType: "unknown", browser: null, ipHash: null });
});
test("session IP hashes are stable for shared secrets and differ across secrets", () => {
 const original = process.env.SESSION_METADATA_HASH_SECRET;
 process.env.SESSION_METADATA_HASH_SECRET = "shared-test-secret";
 const first = createSessionMetadata({ ip: "198.51.100.8" }).ipHash;
 const second = createSessionMetadata({ ip: "198.51.100.8" }).ipHash;
 process.env.SESSION_METADATA_HASH_SECRET = "different-test-secret";
 const different = createSessionMetadata({ ip: "198.51.100.8" }).ipHash;
 if (original === undefined) delete process.env.SESSION_METADATA_HASH_SECRET; else process.env.SESSION_METADATA_HASH_SECRET = original;
 assert.equal(first, second); assert.notEqual(first, different);
});
