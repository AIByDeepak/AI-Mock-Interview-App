const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function summarizeSavedSessions(sessions, now = Date.now()) {
  const entries = Array.isArray(sessions) ? sessions.filter((session) =>
    session && typeof session.mode === "string" && session.mode.trim() && typeof session.created_at === "string" && Number.isFinite(Date.parse(session.created_at))) : [];
  const modes = new Map();
  for (const session of entries) modes.set(session.mode, (modes.get(session.mode) ?? 0) + 1);
  const modeBreakdown = [...modes].map(([mode, count]) => ({ mode, count }))
    .sort((left, right) => right.count - left.count || left.mode.localeCompare(right.mode));
  const recentSince = now - WEEK_MS;
  return {
    total: entries.length,
    completed: entries.filter((session) => String(session.status).toUpperCase() === "COMPLETED").length,
    inProgress: entries.filter((session) => String(session.status).toUpperCase() === "IN_PROGRESS").length,
    modesPracticed: modes.size,
    recentSevenDays: entries.filter((session) => {
      const created = Date.parse(session.created_at);
      return created >= recentSince && created <= now;
    }).length,
    modeBreakdown,
  };
}
