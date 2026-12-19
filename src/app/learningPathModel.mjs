export const DEFAULT_WEEKLY_TARGET = 3;
export const MIN_WEEKLY_TARGET = 1;
export const MAX_WEEKLY_TARGET = 10;
export const DEFAULT_DAILY_TARGET = 1;
export const MIN_DAILY_TARGET = 1;
export const MAX_DAILY_TARGET = 5;
export const MAX_COMPLETED_TOPICS = 100;
export const MAX_TOPIC_NAME_CHARS = 80;
export const MAX_ACCOUNT_ID_CHARS = 128;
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

function defaultPlan() {
  return { version: 2, weeklyTarget: DEFAULT_WEEKLY_TARGET, dailyTarget: DEFAULT_DAILY_TARGET, completedTopics: [] };
}

export function readLearningPlan(storage, accountId) {
  const key = learningPlanStorageKey(accountId);
  if (!key || !storage) return defaultPlan();
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    if (saved?.version === 1) return { ...defaultPlan(), weeklyTarget: normalizeWeeklyTarget(saved.weeklyTarget) };
    if (saved?.version !== 2) return defaultPlan();
    return {
      version: 2,
      weeklyTarget: normalizeWeeklyTarget(saved.weeklyTarget),
      dailyTarget: normalizeDailyTarget(saved.dailyTarget),
      completedTopics: normalizeCompletedTopics(saved.completedTopics),
    };
  } catch {
    return defaultPlan();
  }
}

export function readLearningPlanSnapshot(storage, accountId) {
  return JSON.stringify(readLearningPlan(storage, accountId));
}

export function writeLearningPlan(storage, accountId, updates) {
  const key = learningPlanStorageKey(accountId);
  if (!key || !storage) return false;
  const current = readLearningPlan(storage, accountId);
  const plan = {
    version: 2,
    weeklyTarget: normalizeWeeklyTarget(updates?.weeklyTarget ?? current.weeklyTarget),
    dailyTarget: normalizeDailyTarget(updates?.dailyTarget ?? current.dailyTarget),
    completedTopics: normalizeCompletedTopics(updates?.completedTopics ?? current.completedTopics),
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

export function recommendPracticeModes(sessions, modes, limit = 4, now = Date.now()) {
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
  return names.map((mode, index) => ({ mode, count: practiced.get(mode) ?? 0, order: index }))
    .sort((left, right) => left.count - right.count || left.order - right.order)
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
