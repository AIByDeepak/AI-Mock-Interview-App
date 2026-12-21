export function isCompletedInsightSession(session) {
  return typeof session?.id === "string" && session.id.length > 0
    && String(session.status ?? "").trim().toUpperCase() === "COMPLETED";
}
export function hasNonEmptyTranscript(turns) {
  // The evaluation endpoint requires candidate evidence; interviewer-only
  // transcripts are not a usable scorecard input.
  return Array.isArray(turns) && turns.some((turn) => turn?.speaker === "candidate"
    && typeof turn.content === "string" && turn.content.trim().length > 0);
}

export function readInsightAnalysis(payload) {
  if (!payload || typeof payload !== "object" || typeof payload.analysis !== "string") {
    throw new Error("The insights service returned an invalid report. Retry the analysis.");
  }
  const analysis = payload.analysis.trim();
  if (!analysis) throw new Error("The insights service returned an empty report. Retry the analysis.");
  if (analysis.length > 40_000) throw new Error("The insights report was too large to display safely.");
  return analysis;
}

export function readInterviewEvaluation(payload) {
  const analysis = readInsightAnalysis(payload);
  const overallScore = payload?.overallScore;
  const dimensions = payload?.dimensions;
  if (!Number.isSafeInteger(overallScore) || overallScore < 0 || overallScore > 100 || !Array.isArray(dimensions) || dimensions.length !== 3) {
    throw new Error("The insights service returned an invalid scorecard. Retry the evaluation.");
  }
  const names = ["answer_quality", "role_relevance", "communication"];
  const normalizedDimensions = dimensions.map((dimension, index) => {
    if (dimension?.name !== names[index] || !Number.isSafeInteger(dimension.score) || dimension.score < 1 || dimension.score > 5
      || typeof dimension.evidence !== "string" || !dimension.evidence.trim() || dimension.evidence.length > 280
      || typeof dimension.feedback !== "string" || !dimension.feedback.trim() || dimension.feedback.length > 500) {
      throw new Error("The insights service returned an invalid scorecard. Retry the evaluation.");
    }
    return { name: dimension.name, score: dimension.score, evidence: dimension.evidence.trim(), feedback: dimension.feedback.trim() };
  });
  return { analysis, overallScore, dimensions: normalizedDimensions, cached: payload.cached === true };
}

/** Opaque, non-cryptographic UI request key; never used for authorization or persisted. */
export function createInsightEligibilityKey(token, sessions, retry = 0) {
  const sessionIds = (Array.isArray(sessions) ? sessions : []).map((session) => `${session?.id ?? ""}:${session?.status ?? ""}`).join("|");
  const input = `${token ?? ""}\u0000${retry}\u0000${sessionIds}`;
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) hash = Math.imul(hash ^ input.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(36);
}

export function createInsightAnalysisGate() {
  let generation = 0;
  let accountKey;
  return {
    begin(nextAccountKey) { accountKey = nextAccountKey; generation += 1; return generation; },
    invalidate() { generation += 1; accountKey = undefined; },
    isCurrent(request, currentAccountKey = accountKey) { return request === generation && currentAccountKey === accountKey; },
  };
}

/** Prevent an evaluation, error or consent dialog from crossing account/session boundaries. */
export function insightAccountView({ token, selectedSessionId, loading, loadingToken, error, errorToken,
  result, resultToken, resultSessionId, evaluation, confirmOpen, confirmToken }) {
  const resultMatches = Boolean(token) && token === resultToken && resultSessionId === selectedSessionId;
  return {
    loading: Boolean(token) && token === loadingToken && Boolean(loading),
    error: errorToken ? (token === errorToken ? error : "") : error,
    result: resultMatches ? result : "",
    evaluation: resultMatches ? evaluation : null,
    confirmOpen: Boolean(token) && token === confirmToken && Boolean(confirmOpen),
  };
}

/** Checks only completed sessions, with a small request cap and the caller's account token. */
export async function findEligibleInsightSessions({ sessions, apiBase, token, fetchImpl = fetch, signal, concurrency = 3 }) {
  const completed = (Array.isArray(sessions) ? sessions : []).filter(isCompletedInsightSession);
  const workers = Math.min(completed.length, Math.max(1, Math.min(6, Math.floor(concurrency) || 1)));
  const eligibleIds = new Set();
  let failedCount = 0;
  let cursor = 0;

  async function checkNext() {
    while (!signal?.aborted) {
      const index = cursor++;
      if (index >= completed.length) return;
      const session = completed[index];
      try {
        const response = await fetchImpl(`${apiBase}/api/sessions/${encodeURIComponent(session.id)}/turns`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        });
        if (!response.ok) { failedCount += 1; continue; }
        const turns = await response.json();
        if (hasNonEmptyTranscript(turns)) eligibleIds.add(session.id);
      } catch {
        if (signal?.aborted) return;
        failedCount += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: workers }, () => checkNext()));
  return { eligibleIds: completed.map((session) => session.id).filter((id) => eligibleIds.has(id)), completedCount: completed.length, failedCount };
}
export const INSIGHT_ANALYSIS_TIMEOUT_MS = 75_000;
