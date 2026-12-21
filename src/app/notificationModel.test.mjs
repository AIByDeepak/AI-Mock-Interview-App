import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyNotificationRead, applyNotificationReadAll, createNotificationRequestGate, MAX_NOTIFICATION_ITEMS, notificationError, notificationUnreadLabel, notificationViewState, readNotificationFeed, readNotificationReadAllResult, readNotificationReadResult } from "./notificationModel.mjs";

const componentSource = readFileSync(new URL("./NotificationStudio.tsx", import.meta.url), "utf8");
const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("notification reads are capped and unread total remains the server's aggregate", () => {
  const items = Array.from({ length: MAX_NOTIFICATION_ITEMS + 5 }, (_, index) => ({
    id: `n${index}`, type: "INTERVIEW_COMPLETED", title: "Interview completed", message: "Ready to review",
    created_at: "2026-12-20T10:00:00Z", read_at: null,
  }));
  const feed = readNotificationFeed({ items, unreadCount: 105 });
  assert.equal(feed.items.length, MAX_NOTIFICATION_ITEMS);
  assert.equal(feed.unreadCount, 105);
});

test("notification payloads and mark-read results are validated", () => {
  assert.throws(() => readNotificationFeed({ items: [], unreadCount: -1 }), /invalid response/);
  assert.deepEqual(readNotificationFeed({ items: [{ id: "n1", type: "bad" }], unreadCount: 0 }), { items: [], unreadCount: 0 });
  assert.deepEqual(readNotificationReadResult({ id: "n1", read_at: "2026-12-20T10:00:00Z" }, "n1"), { id: "n1", read_at: "2026-12-20T10:00:00Z" });
  assert.throws(() => readNotificationReadResult({ id: "n2", read_at: "2026-12-20T10:00:00Z" }, "n1"), /confirmed/);
  assert.match(notificationError(401), /Sign in again/);
});

test("read and read-all actions update unread state once and validate server confirmation", () => {
  const items = [
    { id: "n1", read_at: null, title: "First" },
    { id: "n2", read_at: "2026-12-20T09:00:00Z", title: "Second" },
  ];
  const readOne = applyNotificationRead(items, 4, { id: "n1", read_at: "2026-12-20T10:00:00Z" }, "n1");
  assert.equal(readOne.unreadCount, 3);
  assert.equal(readOne.items[0].read_at, "2026-12-20T10:00:00Z");
  const repeated = applyNotificationRead(readOne.items, readOne.unreadCount, { id: "n1", read_at: "2026-12-20T10:00:00Z" }, "n1");
  assert.equal(repeated.unreadCount, 3, "repeated idempotent response must not decrement twice");
  assert.deepEqual(readNotificationReadAllResult({ updated: 3 }), { updated: 3 });
  const readAll = applyNotificationReadAll(items, 5, { updated: 3 }, "2026-12-20T11:00:00Z");
  assert.equal(readAll.unreadCount, 2, "unread items outside the visible feed remain represented");
  assert.equal(readAll.items.filter((item) => !item.read_at).length, 0);
  assert.throws(() => readNotificationReadAllResult({ updated: -1 }), /confirmed/);
  assert.throws(() => applyNotificationRead(items, 2, { id: "foreign", read_at: "2026-12-20T10:00:00Z" }, "n1"), /confirmed/);
});

test("loading, empty, ready and retryable error states are distinct", () => {
  assert.equal(notificationViewState({ loading: true, error: "", items: [] }), "loading");
  assert.equal(notificationViewState({ loading: false, error: "", items: [] }), "empty");
  assert.equal(notificationViewState({ loading: false, error: "network", items: [] }), "error");
  assert.equal(notificationViewState({ loading: false, error: "", items: [{ id: "n1" }] }), "ready");
  assert.match(componentSource, /role="alert"/);
  assert.match(componentSource, /Refresh/);
  assert.match(componentSource, /No notifications yet/);
  assert.match(componentSource, /disabled=\{loading \|\| markingAll \|\| Boolean\(busyId\)\}/);
});

test("unread count does not appear as zero before the first successful feed response", () => {
  assert.equal(notificationUnreadLabel({ hasLoaded: false, loading: true, error: "", unreadCount: 0 }), "Loading unread count");
  assert.equal(notificationUnreadLabel({ hasLoaded: false, loading: false, error: "offline", unreadCount: 0 }), "Unread count unavailable");
  assert.equal(notificationUnreadLabel({ hasLoaded: true, loading: false, error: "", unreadCount: 0 }), "0 unread");
  assert.equal(notificationUnreadLabel({ hasLoaded: true, loading: true, error: "", unreadCount: 7 }), "7 unread");
  assert.match(componentSource, /notificationUnreadLabel\(\{ hasLoaded, loading, error, unreadCount \}\)/);
});

test("stale notification requests cannot update a different signed-in account", () => {
  const gate = createNotificationRequestGate();
  const accountA = gate.begin("token-a");
  assert.equal(gate.isCurrent(accountA, "token-b"), false);
  gate.invalidate();
  const accountB = gate.begin("token-b");
  assert.equal(gate.isCurrent(accountA, "token-a"), false);
  assert.equal(gate.isCurrent(accountB, "token-b"), true);
  assert.match(componentSource, /gate\.current\.isCurrent\(requestId, token\)/);
  assert.match(componentSource, /requestGate\.invalidate\(\)/);
  assert.match(componentSource, /controller\.abort\(\)/);
});

test("notification workflow uses authenticated no-store requests and is reachable from sidebar and bell", () => {
  assert.match(componentSource, /Authorization: `Bearer \$\{token\}`/);
  assert.match(componentSource, /credentials: "omit"/);
  assert.match(componentSource, /cache: "no-store"/);
  assert.match(componentSource, /\/api\/notifications\/read-all/);
  assert.match(componentSource, /aria-label=\{`Mark \$\{item\.title\} as read`\}/);
  assert.match(pageSource, /label:"Notifications",icon:Bell/);
  assert.match(pageSource, /aria-label="Notifications"[^\n]*setPage\("Notifications"\)/);
  assert.match(pageSource, /quickSearchPages[^\n]*"Notifications"/);
});
