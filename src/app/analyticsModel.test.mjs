import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatTrackedPracticeDuration, summarizeSavedSessions } from "./analyticsModel.mjs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

const NOW = Date.parse("2026-12-18T10:00:00.000Z");

test("analytics derives only saved interview counts and last-seven-day activity", () => {
  const summary = summarizeSavedSessions([
    { mode: "DSA & Coding", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", duration_seconds: 900 },
    { mode: "DSA & Coding", status: "IN_PROGRESS", created_at: "2026-12-18T09:00:00.000Z" },
    { mode: "Behavioral", status: "ABANDONED", created_at: "2026-12-01T10:00:00.000Z" },
  ], NOW);
  assert.deepEqual(summary, {
    total: 3,
    completed: 1,
    inProgress: 1,
    totalPracticeSeconds: 900,
    sessionsWithDuration: 1,
    averageScore: null,
    evaluatedSessions: 0,
    historyMayBeTruncated: false,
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
  assert.equal(summary.totalPracticeSeconds, 0);
  assert.equal(summary.sessionsWithDuration, 0);
  assert.equal(summary.averageScore, null);
  assert.equal(summary.evaluatedSessions, 0);
  assert.equal("score" in summary, false);
  assert.equal("averageScore" in summary, true);
});

test("practice chart labels normalize surrounding whitespace and do not split one mode", () => {
  const summary = summarizeSavedSessions([
    { mode: " Java ", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z" },
    { mode: "Java", status: "IN_PROGRESS", created_at: "2026-12-18T09:00:00.000Z" },
  ], NOW);
  assert.equal(summary.modesPracticed, 1);
  assert.deepEqual(summary.modeBreakdown, [{ mode: "Java", count: 2 }]);
});

test("analytics excludes future-dated sessions from totals as well as recent activity", () => {
  const summary = summarizeSavedSessions([
    { mode: "DSA", status: "COMPLETED", created_at: "2026-12-18T09:00:00.000Z", duration_seconds: 60 },
    { mode: "Future record", status: "COMPLETED", created_at: "2026-12-18T10:00:01.000Z", duration_seconds: 900 },
  ], NOW);
  assert.equal(summary.total, 1);
  assert.equal(summary.completed, 1);
  assert.equal(summary.totalPracticeSeconds, 60);
  assert.equal(summary.averageScore, null);
  assert.deepEqual(summary.modeBreakdown, [{ mode: "DSA", count: 1 }]);
});

test("duration analytics includes only bounded completed sessions with server durations", () => {
  const summary = summarizeSavedSessions([
    { mode: "DSA", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", duration_seconds: 120 },
    { mode: "Java", status: "IN_PROGRESS", created_at: "2026-12-17T10:00:00.000Z", duration_seconds: 300 },
    { mode: "HLD", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", duration_seconds: 999_999 },
  ], NOW);
  assert.equal(summary.totalPracticeSeconds, 120);
  assert.equal(summary.sessionsWithDuration, 1);
});

test("tracked practice time distinguishes missing durations from recorded zero minutes", () => {
  assert.equal(formatTrackedPracticeDuration(0, 0), "Not tracked");
  assert.equal(formatTrackedPracticeDuration(0, 1), "0 min");
  assert.equal(formatTrackedPracticeDuration(1, 1), "<1 min");
  assert.equal(formatTrackedPracticeDuration(59, 1), "<1 min");
  assert.equal(formatTrackedPracticeDuration(60, 1), "1 min");
  assert.equal(formatTrackedPracticeDuration(3_661, 2), "1h 1m");
  assert.equal(formatTrackedPracticeDuration(-1, 2), "Not tracked");
});

test("score analytics averages only bounded scores from completed evaluated sessions", () => {
  const summary = summarizeSavedSessions([
    { mode: "Java", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", evaluation_score: 80 },
    { mode: "HLD", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", evaluation_score: 91 },
    { mode: "Coding", status: "IN_PROGRESS", created_at: "2026-12-17T10:00:00.000Z", evaluation_score: 100 },
    { mode: "Old", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", evaluation_score: 101 },
  ], NOW);
  assert.equal(summary.averageScore, 86);
  assert.equal(summary.evaluatedSessions, 2);
});

test("duplicate saved session IDs count once and prefer the latest persisted evaluation", () => {
  const summary = summarizeSavedSessions([
    { id: "session-1", mode: "Java", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", duration_seconds: 120 },
    { id: "session-2", mode: "HLD", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", evaluation_score: 80 },
    { id: "session-1", mode: "Java", status: "COMPLETED", created_at: "2026-12-17T10:00:00.000Z", duration_seconds: 120, evaluation_score: 92 },
  ], NOW);
  assert.equal(summary.total, 2);
  assert.equal(summary.completed, 2);
  assert.equal(summary.totalPracticeSeconds, 120);
  assert.equal(summary.averageScore, 86);
  assert.equal(summary.evaluatedSessions, 2);
  assert.deepEqual(summary.modeBreakdown, [{ mode: "HLD", count: 1 }, { mode: "Java", count: 1 }]);
});

test("analytics flags totals when the API history reaches its 100-session response cap", () => {
  const record = (index) => ({ mode: "DSA", status: "COMPLETED", created_at: new Date(NOW - index * 60_000).toISOString() });
  assert.equal(summarizeSavedSessions(Array.from({ length: 99 }, (_, index) => record(index)), NOW).historyMayBeTruncated, false);
  const capped = summarizeSavedSessions(Array.from({ length: 100 }, (_, index) => record(index)), NOW);
  assert.equal(capped.total, 100);
  assert.equal(capped.historyMayBeTruncated, true);
});

test("analytics has an authenticated workspace destination wired to the real saved sessions", () => {
  assert.match(pageSource, /type Page =[^;]*"Analytics"/);
  assert.match(pageSource, /label:"Analytics",icon:Activity/);
  assert.match(pageSource, /quickSearchPages[^\n]*"Analytics"/);
  assert.match(pageSource, /page==="Analytics"[^\n]*<AnalyticsStudio sessions=\{savedSessions\}\/>/);
});
