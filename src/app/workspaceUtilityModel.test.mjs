import test from "node:test";
import assert from "node:assert/strict";
import { moveSearchActiveIndex, normalizeSearchActiveIndex, recentSessionActivity, searchWorkspace } from "./workspaceUtilityModel.mjs";

test("quick search ranks page and mode matches without returning unrelated items", () => {
  assert.deepEqual(searchWorkspace("  learn ", ["Overview", "Learning Path", "History"], ["Java Interview", "Learning Interview"]), [
    { kind: "mode", value: "Learning Interview" },
    { kind: "page", value: "Learning Path" },
  ]);
  assert.deepEqual(searchWorkspace("", ["Overview"], ["Java Interview"]), []);
  assert.deepEqual(searchWorkspace("zzz", ["Overview"], ["Java Interview"]), []);
  assert.equal(searchWorkspace("a", ["Analytics", "Admin", "Archive"], [], 2).length, 2);
});

test("recent activity uses only well-formed saved sessions and caps the visible list", () => {
  const records = Array.from({ length: 7 }, (_, index) => ({ id: `s${index}`, mode: "Java", role: "Engineer", status: "COMPLETED", created_at: `2026-12-${String(18 - index).padStart(2, "0")}T10:00:00Z` }));
  const list = recentSessionActivity([null, { ...records[0], id: "" }, { ...records[0], created_at: "bad" }, ...records]);
  assert.equal(list.length, 5);
  assert.deepEqual(list.map(({ id }) => id), ["s0", "s1", "s2", "s3", "s4"]);
  assert.deepEqual(recentSessionActivity(undefined), []);
});

test("quick search keyboard selection clamps and wraps across current result bounds", () => {
  assert.equal(normalizeSearchActiveIndex(-1, 3), 0);
  assert.equal(normalizeSearchActiveIndex(9, 3), 2);
  assert.equal(normalizeSearchActiveIndex(0, 0), -1);
  assert.equal(moveSearchActiveIndex(0, 3, "previous"), 2);
  assert.equal(moveSearchActiveIndex(2, 3, "next"), 0);
  assert.equal(moveSearchActiveIndex(1, 3, "none"), 1);
  assert.equal(moveSearchActiveIndex(0, 0, "next"), -1);
});
