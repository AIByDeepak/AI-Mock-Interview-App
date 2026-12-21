const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const SAVED_SESSION_HISTORY_LIMIT = 100;

export function formatTrackedPracticeDuration(seconds, trackedSessions) {
  if (!Number.isSafeInteger(trackedSessions) || trackedSessions <= 0 || !Number.isSafeInteger(seconds) || seconds < 0) return "Not tracked";
  if (seconds > 0 && seconds < 60) return "<1 min";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes} min`;
}

export function summarizeSavedSessions(sessions, now = Date.now()) {
  const historyMayBeTruncated = Array.isArray(sessions) && sessions.length >= SAVED_SESSION_HISTORY_LIMIT;
  const entries = Array.isArray(sessions) ? sessions.filter((session) =>
    session && typeof session.mode === "string" && session.mode.trim() && typeof session.created_at === "string"
      && Number.isFinite(Date.parse(session.created_at)) && Date.parse(session.created_at) <= now)
    .map((session) => ({ ...session, mode: session.mode.trim() })) : [];
  // History can repeat a cursor-boundary row. Count each persisted session once and
  // prefer the later API copy, which may contain a newly saved evaluation score.
  const uniqueEntries = new Map();
  const anonymousEntries = [];
  for (const session of entries) {
    if (typeof session.id === "string" && session.id.trim()) uniqueEntries.set(session.id, session);
    else anonymousEntries.push(session);
  }
  const countedEntries = [...uniqueEntries.values(), ...anonymousEntries];
  const modes = new Map();
  for (const session of countedEntries) modes.set(session.mode, (modes.get(session.mode) ?? 0) + 1);
  const modeBreakdown = [...modes].map(([mode, count]) => ({ mode, count }))
    .sort((left, right) => right.count - left.count || left.mode.localeCompare(right.mode));
  const recentSince = now - WEEK_MS;
  const completedSessions = countedEntries.filter((session) => String(session.status).toUpperCase() === "COMPLETED");
  const durations = completedSessions.map((session) => session.duration_seconds)
    .filter((seconds) => Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 3 * 60 * 60);
  const evaluationScores = completedSessions.map((session) => session.evaluation_score)
    .filter((score) => Number.isSafeInteger(score) && score >= 0 && score <= 100);
  return {
    total: countedEntries.length,
    completed: completedSessions.length,
    inProgress: countedEntries.filter((session) => String(session.status).toUpperCase() === "IN_PROGRESS").length,
    totalPracticeSeconds: durations.reduce((sum, seconds) => sum + seconds, 0),
    sessionsWithDuration: durations.length,
    averageScore: evaluationScores.length
      ? Math.round(evaluationScores.reduce((sum, score) => sum + score, 0) / evaluationScores.length)
      : null,
    evaluatedSessions: evaluationScores.length,
    historyMayBeTruncated,
    modesPracticed: modes.size,
    recentSevenDays: countedEntries.filter((session) => {
      const created = Date.parse(session.created_at);
      return created >= recentSince && created <= now;
    }).length,
    modeBreakdown,
  };
}
