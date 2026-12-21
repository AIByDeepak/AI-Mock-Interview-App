import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountScopeFromJwt, dailySessionProgress, DEFAULT_DAILY_TARGET, DEFAULT_PRACTICE_GOAL, DEFAULT_WEEKLY_TARGET, isLearningTopicComplete, learningPlanRequestBody, learningPlanRequestFailure, learningPlanStorageErrorForAccount, learningPlanStorageKey, learningPlanSyncStatusForAccount, learningSessionsForAccount, learningTopicChecklist, limitTargetRoleDraft, MAX_COMPLETED_TOPICS, MAX_DAILY_TARGET, MAX_TARGET_ROLE_CHARS, MAX_TOPIC_NAME_CHARS, normalizeCompletedTopics, normalizeDailyTarget, normalizeLearningPlanPayload, normalizePracticeGoal, normalizeTargetRole, normalizeWeeklyTarget, practiceModePreferenceMatch, readLearningPlan, readWeeklyTarget, recommendPracticeModes, weeklySessionProgress, writeLearningPlan, writeWeeklyTarget } from "./learningPathModel.mjs";

const NOW = Date.parse("2026-12-18T10:00:00.000Z");
const studioSource = readFileSync(new URL("./LearningPathStudio.tsx", import.meta.url), "utf8");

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
  assert.notEqual(learningPlanStorageKey("Account-A"), learningPlanStorageKey("account-a"), "JWT subjects are opaque and case-sensitive");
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

test("daily progress counts saved sessions in the current UTC day only", () => {
  assert.deepEqual(dailySessionProgress([
    { created_at: "2026-12-18T00:00:00.000Z" },
    { created_at: "2026-12-18T09:00:00.000Z" },
    { created_at: "2026-12-17T23:59:59.999Z" },
    { created_at: "2026-12-18T10:00:01.000Z" },
    { created_at: "invalid" },
  ], 2, NOW), {
    completedCount: 2, target: 2, remaining: 0, percent: 100, dayStart: "2026-12-18T00:00:00.000Z",
  });
  assert.equal(dailySessionProgress([], 0, NOW).target, DEFAULT_DAILY_TARGET);
  assert.equal(normalizeDailyTarget(MAX_DAILY_TARGET + 1), DEFAULT_DAILY_TARGET);
});

test("recommendations favor least-practiced modes without fabricating history", () => {
  assert.deepEqual(recommendPracticeModes([
    { mode: "DSA", created_at: "2026-12-17T10:00:00.000Z" },
    { mode: "DSA", created_at: "2026-12-17T11:00:00.000Z" },
    { mode: "Behavioral", created_at: "2026-12-17T12:00:00.000Z" },
  ], ["DSA", "Behavioral", "System Design"], 3, NOW), [
    { mode: "System Design", count: 0 }, { mode: "Behavioral", count: 1 }, { mode: "DSA", count: 2 },
  ]);
  assert.deepEqual(recommendPracticeModes([], ["A", "B"], 5, NOW), [{ mode: "A", count: 0 }, { mode: "B", count: 0 }]);
});

test("candidate goal and target role preferences rank relevant modes before coverage counts", () => {
  const history = [
    { mode: "DSA & Coding", created_at: "2026-12-17T10:00:00.000Z" },
    { mode: "DSA & Coding", created_at: "2026-12-17T11:00:00.000Z" },
    { mode: "Backend Engineering", created_at: "2026-12-17T12:00:00.000Z" },
  ];
  const modes = ["Behavioral Interview", "DSA & Coding", "Backend Engineering", "System Design"];
  assert.deepEqual(recommendPracticeModes(history, modes, 4, NOW, { practiceGoal: "coding", targetRole: "Backend Engineer" }), [
    { mode: "DSA & Coding", count: 2 },
    { mode: "Backend Engineering", count: 1 },
    { mode: "Behavioral Interview", count: 0 },
    { mode: "System Design", count: 0 },
  ]);
  assert.deepEqual(practiceModePreferenceMatch("Backend Engineering", { targetRole: "Backend Engineer" }), { goalMatch: false, roleMatch: true });
  assert.deepEqual(practiceModePreferenceMatch("System Design", { practiceGoal: "system-design" }), { goalMatch: true, roleMatch: false });
});

test("target role input preserves a trailing separator while stored values stay normalized", () => {
  const draft = limitTargetRoleDraft("Backend ");
  assert.equal(draft, "Backend ");
  assert.equal(`${draft}Engineer`, "Backend Engineer");
  assert.equal(normalizeTargetRole(`${draft}Engineer`), "Backend Engineer");
  assert.equal(limitTargetRoleDraft(` ${"x".repeat(MAX_TARGET_ROLE_CHARS + 5)} `).length, MAX_TARGET_ROLE_CHARS);
  assert.match(studioSource, /value=\{targetRoleDraft && targetRoleDraft\.accountId === accountId \? targetRoleDraft\.value : plan\.targetRole\}/);
  assert.match(studioSource, /onBlur=\{\(\) => \{ if \(targetRoleDraft\?\.accountId === accountId\) setTargetRoleDraft\(null\); \}\}/);
});

test("learning recommendations ignore malformed and future-dated session records", () => {
  assert.deepEqual(recommendPracticeModes([
    { mode: "DSA", created_at: "2026-12-17T10:00:00.000Z" },
    { mode: "DSA", created_at: "invalid" },
    { mode: "DSA", created_at: "2026-12-18T10:00:01.000Z" },
    { mode: " ", created_at: "2026-12-17T10:00:00.000Z" },
    { mode: "Behavioral" },
  ], ["DSA", "Behavioral"], 2, NOW), [
    { mode: "Behavioral", count: 0 }, { mode: "DSA", count: 1 },
  ]);
});

test("learning plan persists bounded daily, weekly, and explicit topic choices per account", () => {
  const storage = memoryStorage();
  const accountA = "account-a";
  const accountB = "account-b";
  assert.deepEqual(readLearningPlan(storage, accountA), {
    version: 3, weeklyTarget: DEFAULT_WEEKLY_TARGET, dailyTarget: DEFAULT_DAILY_TARGET, completedTopics: [],
    practiceGoal: DEFAULT_PRACTICE_GOAL, targetRole: "",
  });
  assert.equal(writeLearningPlan(storage, accountA, {
    weeklyTarget: 6, dailyTarget: 3, completedTopics: [" DSA ", "System Design", "dsa", "x".repeat(MAX_TOPIC_NAME_CHARS + 10)],
    practiceGoal: "coding", targetRole: "  Backend\nEngineer  ",
  }), true);
  assert.deepEqual(readLearningPlan(storage, accountA), {
    version: 3, weeklyTarget: 6, dailyTarget: 3,
    completedTopics: ["DSA", "System Design", "x".repeat(MAX_TOPIC_NAME_CHARS)],
    practiceGoal: "coding", targetRole: "Backend Engineer",
  });
  assert.equal(readLearningPlan(storage, accountB).dailyTarget, DEFAULT_DAILY_TARGET);
  assert.equal(readLearningPlan(storage, accountB).practiceGoal, DEFAULT_PRACTICE_GOAL);
  assert.equal(readWeeklyTarget(storage, accountA), 6);
  assert.equal(writeWeeklyTarget(storage, accountA, 4), true);
  assert.deepEqual(readLearningPlan(storage, accountA).completedTopics, ["DSA", "System Design", "x".repeat(MAX_TOPIC_NAME_CHARS)]);

  const oversizedTopics = Array.from({ length: MAX_COMPLETED_TOPICS + 20 }, (_, index) => `Topic ${index}`);
  assert.equal(writeLearningPlan(storage, accountB, { completedTopics: oversizedTopics }), true);
  assert.equal(readLearningPlan(storage, accountB).completedTopics.length, MAX_COMPLETED_TOPICS);
  assert.equal(normalizeCompletedTopics(oversizedTopics).length, MAX_COMPLETED_TOPICS);
  assert.equal(normalizeTargetRole(` ${"x".repeat(MAX_TARGET_ROLE_CHARS + 20)} `).length, MAX_TARGET_ROLE_CHARS);
  assert.equal(normalizeTargetRole("Developer\u0000\nRole"), "Developer Role");
  assert.equal(normalizePracticeGoal("send-everything-to-ai"), DEFAULT_PRACTICE_GOAL);
  assert.equal(writeLearningPlan(storage, accountA, { targetRole: "private-role", practiceGoal: "not-a-goal" }), true);
  assert.equal(readLearningPlan(storage, accountA).practiceGoal, DEFAULT_PRACTICE_GOAL);
});

test("server learning plans are validated and PUT payloads contain preferences only", () => {
  const plan = normalizeLearningPlanPayload({ dailyTarget: 2, weeklyTarget: 5, practiceGoal: "coding", targetRole: "Backend Engineer", completedTopics: ["DSA", "System Design"] });
  assert.deepEqual(plan, { version: 3, dailyTarget: 2, weeklyTarget: 5, practiceGoal: "coding", targetRole: "Backend Engineer", completedTopics: ["DSA", "System Design"] });
  assert.deepEqual(learningPlanRequestBody(plan), { dailyTarget: 2, weeklyTarget: 5, practiceGoal: "coding", targetRole: "Backend Engineer", completedTopics: ["DSA", "System Design"] });
  assert.throws(() => normalizeLearningPlanPayload({ ...plan, dailyTarget: 7 }), /invalid plan/);
  assert.throws(() => normalizeLearningPlanPayload({ ...plan, completedTopics: ["DSA", "dsa"] }), /invalid preferences/);
  assert.equal(Object.hasOwn(normalizeLearningPlanPayload({ ...plan, content: "resume text" }), "content"), false);
  assert.equal(Object.hasOwn(learningPlanRequestBody(plan), "sessions"), false);
});

test("learning plan UI uses owner-authenticated timeout-protected sync with local retry fallback", () => {
  assert.match(studioSource, /fetch\(`\$\{API_BASE\}\/api\/learning-plan`/);
  assert.match(studioSource, /Authorization: `Bearer \$\{token\}`/);
  assert.match(studioSource, /method: "PUT"/);
  assert.match(studioSource, /8_000/);
  assert.match(studioSource, /remoteReady\.current/);
  assert.match(studioSource, /Retry account sync/);
  assert.match(studioSource, /Changes remain saved in this browser/);
  assert.doesNotMatch(studioSource, /resumeText|jobDescription|interview content/i);
});

test("learning plan reports stale authentication and authorization failures with actionable local-copy guidance", () => {
  assert.match(learningPlanRequestFailure(401, "load"), /Sign in again to load.*browser copy remains available/);
  assert.match(learningPlanRequestFailure(401, "save"), /Sign in again to sync.*browser copy remains available/);
  assert.match(learningPlanRequestFailure(403, "save"), /not authorized to sync.*browser copy remains available/);
  assert.match(learningPlanRequestFailure(503, "save"), /HTTP 503/);
  assert.match(studioSource, /learningPlanRequestFailure\(response\.status, "load"\)/);
  assert.match(studioSource, /learningPlanRequestFailure\(response\.status, "save"\)/);
});

test("storage errors are shown only for the account whose save failed", () => {
  const error = { accountId: "account-a", message: "Browser storage is unavailable." };
  assert.equal(learningPlanStorageErrorForAccount(error, "account-a"), error.message);
  assert.equal(learningPlanStorageErrorForAccount(error, "account-b"), "");
  assert.equal(learningPlanStorageErrorForAccount(null, "account-a"), "");
});

test("sync status is hidden across account changes until the new account hydrates", () => {
  const previousAccountStatus = { accountId: "account-a", status: "saved" };
  assert.equal(learningPlanSyncStatusForAccount(previousAccountStatus, "account-a"), "saved");
  assert.equal(learningPlanSyncStatusForAccount(previousAccountStatus, "account-b"), "loading");
  assert.equal(learningPlanSyncStatusForAccount({ accountId: "account-b", status: "pending" }, "account-b"), "pending");
  assert.match(studioSource, /learningPlanSyncStatusForAccount\(syncStatus, accountId\)/);
});

test("history-derived goals and recommendations hide previous account sessions during token changes", () => {
  const previousAccountSessions = [{ id: "private-session", mode: "DSA", created_at: "2026-12-18T09:00:00.000Z" }];
  assert.deepEqual(learningSessionsForAccount({ token: "token-a", ownerToken: "token-a", sessions: previousAccountSessions }), previousAccountSessions);
  assert.deepEqual(learningSessionsForAccount({ token: "token-b", ownerToken: "token-a", sessions: previousAccountSessions }), []);
  assert.deepEqual(learningSessionsForAccount({ token: "", ownerToken: "token-a", sessions: previousAccountSessions }), []);
  assert.deepEqual(learningSessionsForAccount({ token: "token-a", ownerToken: "token-a", sessions: null }), []);
  assert.match(studioSource, /learningSessionsForAccount\(\{ token, ownerToken, sessions \}\)/);
  assert.match(studioSource, /weeklySessionProgress\(accountSessions/);
  assert.match(studioSource, /dailySessionProgress\(accountSessions/);
  assert.match(studioSource, /recommendPracticeModes\(accountSessions/);
  assert.match(readFileSync(new URL("./page.tsx", import.meta.url), "utf8"), /<LearningPathStudio token=\{token\} ownerToken=\{historyOwnerToken\}/);
});

test("completed topics remain removable when the API mode catalog changes or casing differs", () => {
  assert.deepEqual(learningTopicChecklist(["Java Interview", "System Design"], ["java interview", "Retired Mode"]), [
    { topic: "Java Interview", available: true },
    { topic: "System Design", available: true },
    { topic: "Retired Mode", available: false },
  ]);
  assert.equal(isLearningTopicComplete(["java interview"], "Java Interview"), true);
  assert.equal(isLearningTopicComplete(["Retired Mode"], "retired mode"), true);
  assert.equal(isLearningTopicComplete(["Java Interview"], "System Design"), false);
});

test("learning plan migrates version-one weekly targets and safely rejects unavailable storage", () => {
  const storage = memoryStorage();
  storage.setItem(learningPlanStorageKey("legacy"), JSON.stringify({ version: 1, weeklyTarget: 7 }));
  assert.deepEqual(readLearningPlan(storage, "legacy"), {
    version: 3, weeklyTarget: 7, dailyTarget: DEFAULT_DAILY_TARGET, completedTopics: [],
    practiceGoal: DEFAULT_PRACTICE_GOAL, targetRole: "",
  });
  storage.setItem(learningPlanStorageKey("legacy-v2"), JSON.stringify({ version: 2, weeklyTarget: 5, dailyTarget: 2, completedTopics: ["DSA"] }));
  assert.deepEqual(readLearningPlan(storage, "legacy-v2"), {
    version: 3, weeklyTarget: 5, dailyTarget: 2, completedTopics: ["DSA"],
    practiceGoal: DEFAULT_PRACTICE_GOAL, targetRole: "",
  });
  assert.equal(writeLearningPlan({ getItem: () => null, setItem: () => { throw new Error("quota"); } }, "legacy", { dailyTarget: 2 }), false);
  assert.equal(learningPlanStorageKey("x".repeat(129)), null);
});
