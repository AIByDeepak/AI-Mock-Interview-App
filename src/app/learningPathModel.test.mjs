import test from "node:test";
import assert from "node:assert/strict";
import { accountScopeFromJwt, DEFAULT_WEEKLY_TARGET, learningPlanStorageKey, normalizeWeeklyTarget, readWeeklyTarget, recommendPracticeModes, weeklySessionProgress, writeWeeklyTarget } from "./learningPathModel.mjs";

const NOW = Date.parse("2026-12-18T10:00:00.000Z");

function memoryStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), values };
}

test("weekly target is validated and persisted in an opaque JWT-subject account key", () => {
  const storage = memoryStorage();
  const email = "person@example.test";
  const subject = "9b5c1d70-91aa-42d5-a742-4a345ca1f22a";
  const token = `header.${btoa(JSON.stringify({ sub: subject, email })).replaceAll("=", "")}.signature`;
  const accountId = accountScopeFromJwt(token);
  const key = learningPlanStorageKey(accountId);
  assert.equal(accountId, subject);
  assert.notEqual(learningPlanStorageKey(subject), learningPlanStorageKey("7ef69025-48db-47bb-8c7e-83e3513c429a"));
  assert.equal(writeWeeklyTarget(storage, accountId, 5), true);
  assert.equal(readWeeklyTarget(storage, accountId), 5);
  assert.equal(readWeeklyTarget(storage, "7ef69025-48db-47bb-8c7e-83e3513c429a"), DEFAULT_WEEKLY_TARGET);
  assert.equal(writeWeeklyTarget(storage, accountId, 50), true);
  assert.equal(readWeeklyTarget(storage, accountId), DEFAULT_WEEKLY_TARGET);
  assert.equal(key.includes(email), false);
  assert.equal([...storage.values.keys()].some((storedKey) => storedKey.includes(email) || storedKey.includes(token)), false);
  assert.equal([...storage.values.values()].some((storedValue) => storedValue.includes(email) || storedValue.includes(token)), false);
  assert.equal(normalizeWeeklyTarget("2"), 2);
  assert.equal(normalizeWeeklyTarget(2.5), DEFAULT_WEEKLY_TARGET);
  assert.equal(writeWeeklyTarget(storage, "", 4), false);
  assert.equal(accountScopeFromJwt("malformed-token"), "");
});

test("weekly progress counts only real saved sessions in the current UTC week", () => {
  const progress = weeklySessionProgress([
    { created_at: "2026-12-15T10:00:00.000Z" },
    { created_at: "2026-12-18T09:00:00.000Z" },
    { created_at: "2026-12-13T23:59:59.999Z" },
    { created_at: "2026-12-18T10:00:01.000Z" },
    { created_at: "invalid" },
  ], 3, NOW);
  assert.deepEqual(progress, { completedCount: 2, target: 3, remaining: 1, percent: 67, weekStart: "2026-12-14T00:00:00.000Z" });
  assert.equal(weeklySessionProgress([{ created_at: "2026-12-18T09:00:00.000Z" }], 1, NOW).percent, 100);
});

test("recommendations favor least-practiced modes without fabricating history", () => {
  assert.deepEqual(recommendPracticeModes([
    { mode: "DSA" }, { mode: "DSA" }, { mode: "Behavioral" },
  ], ["DSA", "Behavioral", "System Design"], 3), [
    { mode: "System Design", count: 0 }, { mode: "Behavioral", count: 1 }, { mode: "DSA", count: 2 },
  ]);
  assert.deepEqual(recommendPracticeModes([], ["A", "B"], 5), [{ mode: "A", count: 0 }, { mode: "B", count: 0 }]);
});
