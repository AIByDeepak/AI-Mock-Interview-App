const MAX_QUICK_RESULTS = 10;
const MAX_RECENT_ACTIVITY = 5;

export function searchWorkspace(query, pages, interviewModes, limit = MAX_QUICK_RESULTS) {
  const needle = typeof query === "string" ? query.trim().toLocaleLowerCase() : "";
  if (!needle || !Number.isSafeInteger(limit) || limit <= 0) return [];
  const candidates = [
    ...(Array.isArray(pages) ? pages : []).filter((value) => typeof value === "string" && value.trim())
      .map((value) => ({ kind: "page", value })),
    ...(Array.isArray(interviewModes) ? interviewModes : []).filter((value) => typeof value === "string" && value.trim())
      .map((value) => ({ kind: "mode", value })),
  ];
  return candidates
    .filter(({ value }) => value.toLocaleLowerCase().includes(needle))
    .sort((left, right) => {
      const leftStarts = left.value.toLocaleLowerCase().startsWith(needle) ? 0 : 1;
      const rightStarts = right.value.toLocaleLowerCase().startsWith(needle) ? 0 : 1;
      return leftStarts - rightStarts || left.value.localeCompare(right.value) || left.kind.localeCompare(right.kind);
    })
    .slice(0, Math.min(limit, MAX_QUICK_RESULTS));
}

export function normalizeSearchActiveIndex(index, resultCount) {
  if (!Number.isSafeInteger(resultCount) || resultCount <= 0) return -1;
  if (!Number.isSafeInteger(index)) return 0;
  if (index < 0) return -1;
  return Math.min(index, resultCount - 1);
}

export function moveSearchActiveIndex(index, resultCount, direction) {
  if (!Number.isSafeInteger(resultCount) || resultCount <= 0) return -1;
  if (index < 0 && direction === "next") return 0;
  if (index < 0 && direction === "previous") return resultCount - 1;
  const current = normalizeSearchActiveIndex(index, resultCount);
  const step = direction === "previous" ? -1 : direction === "next" ? 1 : 0;
  if (!step) return current;
  return (current + step + resultCount) % resultCount;
}

/** Restores keyboard focus only while the original trigger is still mounted. */
export function restoreWorkspaceTriggerFocus(target) {
  if (!target || target.isConnected !== true || typeof target.focus !== "function") return false;
  target.focus();
  return true;
}

export function recentSessionActivity(sessions, limit = MAX_RECENT_ACTIVITY) {
  if (!Array.isArray(sessions) || !Number.isSafeInteger(limit) || limit <= 0) return [];
  return sessions.filter((session) => session && typeof session.id === "string" && session.id.trim()
    && typeof session.mode === "string" && session.mode.trim() && typeof session.role === "string" && session.role.trim()
    && typeof session.status === "string" && session.status.trim() && typeof session.created_at === "string"
    && Number.isFinite(Date.parse(session.created_at)))
    .slice(0, Math.min(limit, MAX_RECENT_ACTIVITY));
}

/** Derives a local-calendar practice streak from saved sessions, without inventing activity. */
export function summarizePracticeStreak(sessions, now) {
  const fallback = { currentStreak: 0, week: [] };
  if (!Array.isArray(sessions) || !(now instanceof Date) || !Number.isFinite(now.getTime())) return fallback;

  const localDateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const practicedDates = new Set();
  for (const session of sessions) {
    if (!session || typeof session.created_at !== "string") continue;
    const timestamp = Date.parse(session.created_at);
    if (!Number.isFinite(timestamp) || timestamp > now.getTime()) continue;
    practicedDates.add(localDateKey(new Date(timestamp)));
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = localDateKey(today);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const start = practicedDates.has(todayKey) ? today : practicedDates.has(localDateKey(yesterday)) ? yesterday : null;
  let currentStreak = 0;
  if (start) {
    for (let offset = 0; ; offset += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() - offset);
      if (!practicedDates.has(localDateKey(date))) break;
      currentStreak += 1;
    }
  }

  const mondayOffset = (today.getDay() + 6) % 7;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset);
  const labels = ["M", "T", "W", "T", "F", "S", "S"];
  const week = labels.map((label, index) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
    return { label, dateKey: localDateKey(date), practiced: practicedDates.has(localDateKey(date)) };
  });
  return { currentStreak, week };
}
