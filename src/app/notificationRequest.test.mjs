import test from "node:test";
import assert from "node:assert/strict";
import { NOTIFICATION_REQUEST_TIMEOUT_MS, requestNotificationJson } from "./notificationRequest.mjs";

test("notification requests use a bounded deadline even while parsing the response body", async () => {
  let aborted = false;
  const fetchStub = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); }, { once: true });
  });
  await assert.rejects(requestNotificationJson(fetchStub, "/api/notifications", {}, 5), /took too long/);
  assert.equal(aborted, true);
  assert.equal(NOTIFICATION_REQUEST_TIMEOUT_MS, 15_000);
});

test("caller cancellation is preserved instead of being reported as a timeout", async () => {
  const parent = new AbortController();
  const fetchStub = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("request cancelled")), { once: true });
    parent.abort();
  });
  await assert.rejects(requestNotificationJson(fetchStub, "/api/notifications", { signal: parent.signal }, 100), /request cancelled/);
});

test("notification errors retain the actionable authorization response", async () => {
  const payload = await requestNotificationJson(async () => ({ ok: true, json: async () => ({ items: [], unreadCount: 0 }) }), "/api/notifications");
  assert.deepEqual(payload, { items: [], unreadCount: 0 });
  await assert.rejects(requestNotificationJson(async () => ({ ok: false, status: 401 }), "/api/notifications"), /Sign in again/);
});

test("invalid JSON failures are surfaced to the notification retry state", async () => {
  await assert.rejects(requestNotificationJson(async () => ({ ok: true, json: async () => { throw new Error("invalid JSON"); } }), "/api/notifications"), /invalid JSON/);
});
