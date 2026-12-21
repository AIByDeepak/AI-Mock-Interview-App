import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { moveSearchActiveIndex, normalizeSearchActiveIndex, recentSessionActivity, restoreWorkspaceTriggerFocus, searchWorkspace, summarizePracticeStreak } from "./workspaceUtilityModel.mjs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("quick search ranks page and mode matches without returning unrelated items", () => {
  assert.deepEqual(searchWorkspace("  learn ", ["Overview", "Learning Path", "History"], ["Java Interview", "Learning Interview"]), [
    { kind: "mode", value: "Learning Interview" },
    { kind: "page", value: "Learning Path" },
  ]);
  assert.deepEqual(searchWorkspace("", ["Overview"], ["Java Interview"]), []);
  assert.deepEqual(searchWorkspace("zzz", ["Overview"], ["Java Interview"]), []);
  assert.equal(searchWorkspace("a", ["Analytics", "Admin", "Archive"], [], 2).length, 2);
  const oversizedCatalog = Array.from({ length: 15 }, (_, index) => `Mode ${index}`);
  assert.equal(searchWorkspace("mode", [], oversizedCatalog, 100).length, 10, "quick search keeps its bounded result cap even when a caller asks for more");
});

test("recent activity uses only well-formed saved sessions and caps the visible list", () => {
  const records = Array.from({ length: 7 }, (_, index) => ({ id: `s${index}`, mode: "Java", role: "Engineer", status: "COMPLETED", created_at: `2026-12-${String(18 - index).padStart(2, "0")}T10:00:00Z` }));
  const list = recentSessionActivity([null, { ...records[0], id: "" }, { ...records[0], created_at: "bad" }, ...records]);
  assert.equal(list.length, 5);
  assert.deepEqual(list.map(({ id }) => id), ["s0", "s1", "s2", "s3", "s4"]);
  assert.deepEqual(recentSessionActivity(undefined), []);
});

test("practice streak counts consecutive local dates through today or yesterday", () => {
  const now = new Date(2026, 11, 21, 12);
  const sessions = [0, 1, 2].map((daysAgo, index) => ({
    id: `session-${index}`,
    created_at: new Date(2026, 11, 21 - daysAgo, 9).toISOString(),
  }));
  const result = summarizePracticeStreak(sessions, now);
  assert.equal(result.currentStreak, 3);
  assert.equal(result.week.filter((day) => day.practiced).length, 1);

  const yesterdayOnly = summarizePracticeStreak([sessions[1], sessions[2]], now);
  assert.equal(yesterdayOnly.currentStreak, 2);
});

test("practice streak refuses gaps, malformed records, and future activity", () => {
  const now = new Date(2026, 11, 21, 12);
  const yesterday = new Date(2026, 11, 20, 9).toISOString();
  const old = new Date(2026, 11, 18, 9).toISOString();
  const future = new Date(2026, 11, 22, 9).toISOString();
  assert.equal(summarizePracticeStreak([{ created_at: old }, { created_at: yesterday }], now).currentStreak, 1);
  assert.equal(summarizePracticeStreak([{ created_at: future }, { created_at: "invalid" }], now).currentStreak, 0);
  assert.equal(summarizePracticeStreak(undefined, now).week.length, 0);
  assert.equal(summarizePracticeStreak([], new Date(Number.NaN)).currentStreak, 0);
});

test("sidebar streak is derived from saved sessions rather than a placeholder number", () => {
  assert.match(pageSource, /summarizePracticeStreak\(savedSessions, practiceClock\)/);
  assert.match(pageSource, /setPracticeClock\(new Date\(\)\)/);
  assert.match(pageSource, /practiceStreak\.week\.map/);
  assert.doesNotMatch(pageSource, /className="streak-number">0/);
});

test("quick search keyboard selection clamps and wraps across current result bounds", () => {
  assert.equal(normalizeSearchActiveIndex(-1, 3), -1);
  assert.equal(normalizeSearchActiveIndex(9, 3), 2);
  assert.equal(normalizeSearchActiveIndex(0, 0), -1);
  assert.equal(moveSearchActiveIndex(0, 3, "previous"), 2);
  assert.equal(moveSearchActiveIndex(2, 3, "next"), 0);
  assert.equal(moveSearchActiveIndex(1, 3, "none"), 1);
  assert.equal(moveSearchActiveIndex(0, 0, "next"), -1);
});

test("quick search starts from the first visible result after an empty result set fills", () => {
  assert.equal(moveSearchActiveIndex(-1, 0, "next"), -1);
  assert.equal(moveSearchActiveIndex(-1, 3, "next"), 0, "ArrowDown selects the first result rather than skipping it");
  assert.equal(moveSearchActiveIndex(-1, 3, "previous"), 2, "ArrowUp starts at the last result when none is active");
});

test("closing a topbar dialog restores focus only to a still-mounted trigger", () => {
  let focused = 0;
  const mounted = { isConnected: true, focus() { focused += 1; } };
  const removed = { isConnected: false, focus() { focused += 100; } };
  assert.equal(restoreWorkspaceTriggerFocus(mounted), true);
  assert.equal(restoreWorkspaceTriggerFocus(removed), false);
  assert.equal(restoreWorkspaceTriggerFocus(null), false);
  assert.equal(focused, 1);
});
