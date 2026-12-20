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
    .slice(0, limit);
}

export function normalizeSearchActiveIndex(index, resultCount) {
  if (!Number.isSafeInteger(resultCount) || resultCount <= 0) return -1;
  if (!Number.isSafeInteger(index) || index < 0) return 0;
  return Math.min(index, resultCount - 1);
}

export function moveSearchActiveIndex(index, resultCount, direction) {
  if (!Number.isSafeInteger(resultCount) || resultCount <= 0) return -1;
  const current = normalizeSearchActiveIndex(index, resultCount);
  const step = direction === "previous" ? -1 : direction === "next" ? 1 : 0;
  if (!step) return current;
  return (current + step + resultCount) % resultCount;
}

export function recentSessionActivity(sessions, limit = MAX_RECENT_ACTIVITY) {
  if (!Array.isArray(sessions) || !Number.isSafeInteger(limit) || limit <= 0) return [];
  return sessions.filter((session) => session && typeof session.id === "string" && session.id.trim()
    && typeof session.mode === "string" && session.mode.trim() && typeof session.role === "string" && session.role.trim()
    && typeof session.status === "string" && session.status.trim() && typeof session.created_at === "string"
    && Number.isFinite(Date.parse(session.created_at)))
    .slice(0, Math.min(limit, MAX_RECENT_ACTIVITY));
}
