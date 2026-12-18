import test from "node:test";
import assert from "node:assert/strict";
import { summarizeSavedSessions } from "./analyticsModel.mjs";

const NOW = Date.parse("2026-12-18T10:00:00.000Z");

test("analytics derives only saved interview counts and last-seven-day activity", () => {
  const summary = summarizeSavedSessions([
    { mode: "DSA & Coding", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z" },
    { mode: "DSA & Coding", status: "IN_PROGRESS", created_at: "2026-12-18T09:00:00.000Z" },
    { mode: "Behavioral", status: "ABANDONED", created_at: "2026-12-01T10:00:00.000Z" },
  ], NOW);
  assert.deepEqual(summary, {
    total: 3,
    completed: 1,
    inProgress: 1,
    modesPracticed: 2,
    recentSevenDays: 2,
    modeBreakdown: [{ mode: "DSA & Coding", count: 2 }, { mode: "Behavioral", count: 1 }],
  });
});

test("analytics ignores malformed history and never invents scores or durations", () => {
  const summary = summarizeSavedSessions([null, {}, { mode: "", created_at: "2026-12-18T09:00:00.000Z" }, { mode: "Java", created_at: "invalid" }], NOW);
  assert.equal(summary.total, 0);
  assert.equal(summary.completed, 0);
  assert.equal(summary.recentSevenDays, 0);
  assert.equal("score" in summary, false);
  assert.equal("duration" in summary, false);
});
