export const DEFAULT_WEEKLY_TARGET = 3;
export const MIN_WEEKLY_TARGET = 1;
export const MAX_WEEKLY_TARGET = 10;
const STORAGE_PREFIX = "interviewos-learning-plan-v1";

export function accountScopeFromJwt(token) {
  if (typeof token !== "string") return "";
  const payloadPart = token.split(".")[1];
  if (!payloadPart) return "";
  try {
    const base64 = payloadPart.replaceAll("-", "+").replaceAll("_", "/");
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    return typeof payload.sub === "string" ? payload.sub.trim() : "";
  } catch {
    return "";
  }
}

export function learningPlanStorageKey(accountId) {
  if (typeof accountId !== "string" || !accountId.trim()) return null;
  return `${STORAGE_PREFIX}:${encodeURIComponent(accountId.trim().toLowerCase())}`;
}

export function normalizeWeeklyTarget(value) {
  const target = Number(value);
  return Number.isInteger(target) && target >= MIN_WEEKLY_TARGET && target <= MAX_WEEKLY_TARGET
    ? target : DEFAULT_WEEKLY_TARGET;
}

export function readWeeklyTarget(storage, accountId) {
  const key = learningPlanStorageKey(accountId);
  if (!key || !storage) return DEFAULT_WEEKLY_TARGET;
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    return saved?.version === 1 ? normalizeWeeklyTarget(saved.weeklyTarget) : DEFAULT_WEEKLY_TARGET;
  } catch {
    return DEFAULT_WEEKLY_TARGET;
  }
}

export function writeWeeklyTarget(storage, accountId, value) {
  const key = learningPlanStorageKey(accountId);
  if (!key || !storage) return false;
  const weeklyTarget = normalizeWeeklyTarget(value);
  try {
    storage.setItem(key, JSON.stringify({ version: 1, weeklyTarget }));
    return true;
  } catch {
    return false;
  }
}

export function recommendPracticeModes(sessions, modes, limit = 4) {
  const names = Array.isArray(modes) ? [...new Set(modes.filter((mode) => typeof mode === "string" && mode.trim()))] : [];
  const practiced = new Map();
  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (session && typeof session.mode === "string") practiced.set(session.mode, (practiced.get(session.mode) ?? 0) + 1);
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
