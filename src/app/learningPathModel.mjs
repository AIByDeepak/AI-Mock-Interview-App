export const DEFAULT_WEEKLY_TARGET = 3;
export const MIN_WEEKLY_TARGET = 1;
export const MAX_WEEKLY_TARGET = 10;
export const DEFAULT_DAILY_TARGET = 1;
export const MIN_DAILY_TARGET = 1;
export const MAX_DAILY_TARGET = 5;
export const MAX_COMPLETED_TOPICS = 100;
export const MAX_TOPIC_NAME_CHARS = 80;
export const MAX_TARGET_ROLE_CHARS = 100;
export const MAX_ACCOUNT_ID_CHARS = 128;
export const DEFAULT_PRACTICE_GOAL = "balanced";
export const PRACTICE_GOALS = Object.freeze(["balanced", "coding", "system-design", "communication", "technical-depth"]);
const STORAGE_PREFIX = "interviewos-learning-plan-v1";

export function accountScopeFromJwt(token) {
  if (typeof token !== "string") return "";
  const payloadPart = token.split(".")[1];
  if (!payloadPart) return "";
  try {
    const base64 = payloadPart.replaceAll("-", "+").replaceAll("_", "/");
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    return typeof payload.sub === "string" && payload.sub.trim().length <= MAX_ACCOUNT_ID_CHARS
      ? payload.sub.trim() : "";
  } catch {
    return "";
  }
}

export function learningPlanStorageKey(accountId) {
  if (typeof accountId !== "string" || !accountId.trim() || accountId.trim().length > MAX_ACCOUNT_ID_CHARS) return null;
  // JWT subjects are opaque and may be case-sensitive; normalizing case could merge
  // separate accounts' browser-local plans.
  return `${STORAGE_PREFIX}:${encodeURIComponent(accountId.trim())}`;
}

export function learningPlanStorageErrorForAccount(error, accountId) {
  return error && error.accountId === accountId && typeof error.message === "string" ? error.message : "";
}

export function learningPlanSyncStatusForAccount(statusRecord, accountId) {
  if (!statusRecord || statusRecord.accountId !== accountId) return "loading";
  return ["loading", "local", "pending", "saving", "saved"].includes(statusRecord.status)
    ? statusRecord.status : "loading";
}

/** Never render history-derived progress or recommendations from a previous account. */
export function learningSessionsForAccount({ token, ownerToken, sessions } = {}) {
  return typeof token === "string" && token && token === ownerToken && Array.isArray(sessions) ? sessions : [];
}

export function learningPlanRequestFailure(status, phase) {
  const action = phase === "load" ? "load" : "sync";
  if (status === 401) return `Your sign-in is no longer accepted by the API. Sign in again to ${action} your learning plan; your browser copy remains available.`;
  if (status === 403) return `Your account is not authorized to ${action} this learning plan. Your browser copy remains available.`;
  return `Could not ${action} account learning plan (HTTP ${status}).`;
}

export function normalizeWeeklyTarget(value) {
  const target = Number(value);
  return Number.isInteger(target) && target >= MIN_WEEKLY_TARGET && target <= MAX_WEEKLY_TARGET
    ? target : DEFAULT_WEEKLY_TARGET;
}

export function normalizeDailyTarget(value) {
  const target = Number(value);
  return Number.isInteger(target) && target >= MIN_DAILY_TARGET && target <= MAX_DAILY_TARGET
    ? target : DEFAULT_DAILY_TARGET;
}

export function normalizePracticeGoal(value) {
  return PRACTICE_GOALS.includes(value) ? value : DEFAULT_PRACTICE_GOAL;
}

export function normalizeTargetRole(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_TARGET_ROLE_CHARS);
}

/** Input-only role draft; preserve a trailing space until the user finishes typing. */
export function limitTargetRoleDraft(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").slice(0, MAX_TARGET_ROLE_CHARS);
}

export function normalizeCompletedTopics(value) {
  if (!Array.isArray(value)) return [];
  const names = [];
  const seen = new Set();
  for (const topic of value) {
    if (typeof topic !== "string") continue;
    const name = topic.trim().slice(0, MAX_TOPIC_NAME_CHARS);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    if (names.length >= MAX_COMPLETED_TOPICS) break;
  }
  return names;
}

export function learningTopicChecklist(modes, completedTopics) {
  const available = normalizeCompletedTopics(modes);
  const saved = normalizeCompletedTopics(completedTopics);
  const availableKeys = new Set(available.map((name) => name.toLowerCase()));
  return [
    ...available.map((topic) => ({ topic, available: true })),
    ...saved.filter((topic) => !availableKeys.has(topic.toLowerCase())).map((topic) => ({ topic, available: false })),
  ];
}

export function isLearningTopicComplete(completedTopics, topic) {
  const target = typeof topic === "string" ? topic.trim().toLowerCase() : "";
  return Boolean(target && normalizeCompletedTopics(completedTopics).some((saved) => saved.toLowerCase() === target));
}

function defaultPlan() {
  return { version: 3, weeklyTarget: DEFAULT_WEEKLY_TARGET, dailyTarget: DEFAULT_DAILY_TARGET,
    completedTopics: [], practiceGoal: DEFAULT_PRACTICE_GOAL, targetRole: "" };
}

export function readLearningPlan(storage, accountId) {
  const key = learningPlanStorageKey(accountId);
  if (!key || !storage) return defaultPlan();
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    if (saved?.version === 1) return { ...defaultPlan(), weeklyTarget: normalizeWeeklyTarget(saved.weeklyTarget) };
    if (saved?.version === 2) return {
      ...defaultPlan(), weeklyTarget: normalizeWeeklyTarget(saved.weeklyTarget),
      dailyTarget: normalizeDailyTarget(saved.dailyTarget), completedTopics: normalizeCompletedTopics(saved.completedTopics),
    };
    if (saved?.version !== 3) return defaultPlan();
    return {
      version: 3,
      weeklyTarget: normalizeWeeklyTarget(saved.weeklyTarget),
      dailyTarget: normalizeDailyTarget(saved.dailyTarget),
      completedTopics: normalizeCompletedTopics(saved.completedTopics),
      practiceGoal: normalizePracticeGoal(saved.practiceGoal),
      targetRole: normalizeTargetRole(saved.targetRole),
    };
  } catch {
    return defaultPlan();
  }
}

export function readLearningPlanSnapshot(storage, accountId) {
  return JSON.stringify(readLearningPlan(storage, accountId));
}

export function normalizeLearningPlanPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || !Number.isInteger(value.dailyTarget) || value.dailyTarget < MIN_DAILY_TARGET || value.dailyTarget > MAX_DAILY_TARGET
    || !Number.isInteger(value.weeklyTarget) || value.weeklyTarget < MIN_WEEKLY_TARGET || value.weeklyTarget > MAX_WEEKLY_TARGET
    || !PRACTICE_GOALS.includes(value.practiceGoal) || typeof value.targetRole !== "string"
    || !Array.isArray(value.completedTopics) || value.completedTopics.length > MAX_COMPLETED_TOPICS) {
    throw new Error("The learning plan service returned an invalid plan.");
  }
  const targetRole = normalizeTargetRole(value.targetRole);
  const completedTopics = normalizeCompletedTopics(value.completedTopics);
  if (targetRole !== value.targetRole.trim() || completedTopics.length !== value.completedTopics.length
    || completedTopics.some((topic, index) => topic !== value.completedTopics[index])) {
    throw new Error("The learning plan service returned invalid preferences.");
  }
  return { version: 3, dailyTarget: value.dailyTarget, weeklyTarget: value.weeklyTarget,
    practiceGoal: value.practiceGoal, targetRole, completedTopics };
}

export function learningPlanRequestBody(plan) {
  const normalized = normalizeLearningPlanPayload({
    dailyTarget: plan?.dailyTarget,
    weeklyTarget: plan?.weeklyTarget,
    practiceGoal: plan?.practiceGoal,
    targetRole: plan?.targetRole,
    completedTopics: plan?.completedTopics,
  });
  return {
    dailyTarget: normalized.dailyTarget,
    weeklyTarget: normalized.weeklyTarget,
    practiceGoal: normalized.practiceGoal,
    targetRole: normalized.targetRole,
    completedTopics: normalized.completedTopics,
  };
}

export function writeLearningPlan(storage, accountId, updates) {
  const key = learningPlanStorageKey(accountId);
  if (!key || !storage) return false;
  const current = readLearningPlan(storage, accountId);
  const plan = {
    version: 3,
    weeklyTarget: normalizeWeeklyTarget(updates?.weeklyTarget ?? current.weeklyTarget),
    dailyTarget: normalizeDailyTarget(updates?.dailyTarget ?? current.dailyTarget),
    completedTopics: normalizeCompletedTopics(updates?.completedTopics ?? current.completedTopics),
    practiceGoal: normalizePracticeGoal(updates?.practiceGoal ?? current.practiceGoal),
    targetRole: normalizeTargetRole(updates?.targetRole ?? current.targetRole),
  };
  try {
    storage.setItem(key, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function readWeeklyTarget(storage, accountId) {
  return readLearningPlan(storage, accountId).weeklyTarget;
}

export function writeWeeklyTarget(storage, accountId, value) {
  return writeLearningPlan(storage, accountId, { weeklyTarget: value });
}

const GOAL_MODE_KEYWORDS = Object.freeze({
  coding: ["coding", "code", "dsa", "algorithm", "debug", "sql"],
  "system-design": ["design", "architecture", "hld", "lld", "distributed", "microservices"],
  communication: ["behavioral", "hiring", "hr", "communication", "leadership", "aptitude"],
  "technical-depth": ["technical", "engineering", "java", "spring", "backend", "frontend", "cloud", "devops", "kubernetes", "database", "machine learning", "generative ai"],
});
const ROLE_STOP_WORDS = new Set(["engineer", "engineering", "developer", "development", "senior", "junior", "staff", "lead", "principal", "manager", "role", "the", "and", "for"]);

export function practiceModePreferenceMatch(mode, preferences = {}) {
  const normalizedMode = String(mode ?? "").toLowerCase();
  const goal = normalizePracticeGoal(preferences.practiceGoal);
  const goalMatch = (GOAL_MODE_KEYWORDS[goal] ?? []).some((keyword) => normalizedMode.includes(keyword));
  const roleTokens = normalizeTargetRole(preferences.targetRole).toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const roleMatch = roleTokens.some((token) => !ROLE_STOP_WORDS.has(token) && normalizedMode.match(/[a-z0-9]+/g)?.includes(token));
  return { goalMatch, roleMatch };
}

export function recommendPracticeModes(sessions, modes, limit = 4, now = Date.now(), preferences = {}) {
  const names = Array.isArray(modes) ? [...new Set(modes.filter((mode) => typeof mode === "string" && mode.trim()).map((mode) => mode.trim()))] : [];
  const practiced = new Map();
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (!session || typeof session.mode !== "string" || !session.mode.trim() || typeof session.created_at !== "string") continue;
      const createdAt = Date.parse(session.created_at);
      if (!Number.isFinite(createdAt) || createdAt > now) continue;
      const mode = session.mode.trim();
      practiced.set(mode, (practiced.get(mode) ?? 0) + 1);
    }
  }
  return names.map((mode, index) => ({ mode, count: practiced.get(mode) ?? 0, order: index,
    match: practiceModePreferenceMatch(mode, preferences) }))
    .sort((left, right) => Number(right.match.goalMatch) - Number(left.match.goalMatch)
      || Number(right.match.roleMatch) - Number(left.match.roleMatch)
      || left.count - right.count || left.order - right.order)
    .slice(0, Math.max(0, Math.min(names.length, Math.floor(limit))))
    .map(({ mode, count }) => ({ mode, count }));
}

export function weeklySessionProgress(sessions, weeklyTarget, now = Date.now()) {
  const current = new Date(now);
  const dayOffset = (current.getUTCDay() + 6) % 7;
  const start = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate() - dayOffset);
  const end = start + 7 * 24 * 60 * 60 * 1000;
  const completedCount = Array.isArray(sessions) ? sessions.filter((session) => {
    if (!session || typeof session.created_at !== "string") return false;
    const created = Date.parse(session.created_at);
    return Number.isFinite(created) && created >= start && created < end && created <= now;
  }).length : 0;
  const target = normalizeWeeklyTarget(weeklyTarget);
  return {
    completedCount,
    target,
    remaining: Math.max(0, target - completedCount),
    percent: Math.min(100, Math.round((completedCount / target) * 100)),
    weekStart: new Date(start).toISOString(),
  };
}

export function dailySessionProgress(sessions, dailyTarget, now = Date.now()) {
  const current = new Date(now);
  const start = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate());
  const end = start + 24 * 60 * 60 * 1000;
  const completedCount = Array.isArray(sessions) ? sessions.filter((session) => {
    if (!session || typeof session.created_at !== "string") return false;
    const created = Date.parse(session.created_at);
    return Number.isFinite(created) && created >= start && created < end && created <= now;
  }).length : 0;
  const target = normalizeDailyTarget(dailyTarget);
  return {
    completedCount,
    target,
    remaining: Math.max(0, target - completedCount),
    percent: Math.min(100, Math.round((completedCount / target) * 100)),
    dayStart: new Date(start).toISOString(),
  };
}
