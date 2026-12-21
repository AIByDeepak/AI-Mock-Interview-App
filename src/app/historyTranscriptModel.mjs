export function createHistoryTranscriptGate() {
  let generation = 0;
  let accountKey;
  return {
    begin(nextAccountKey) { accountKey = nextAccountKey; generation += 1; return generation; },
    invalidate() { generation += 1; accountKey = undefined; },
    isCurrent(request, currentAccountKey = accountKey) { return request === generation && currentAccountKey === accountKey; },
  };
}

/** Hide session and transcript state unless it was loaded for the active account. */
export function historyAccountView({ token, ownerToken, selectedToken, turnsToken, sessions, selected, turns, cursor, hasMore,
  pageLoading, pageLoadingToken, pageError, pageErrorToken, transcriptLoading, transcriptLoadingToken,
  transcriptError, transcriptErrorToken }) {
  const ownsData = Boolean(token) && token === ownerToken;
  return {
    sessions: ownsData && Array.isArray(sessions) ? sessions : [],
    selected: Boolean(token) && token === selectedToken ? selected : null,
    turns: Boolean(token) && token === turnsToken && Array.isArray(turns) ? turns : [],
    cursor: ownsData ? cursor : null,
    hasMore: ownsData && Boolean(hasMore),
    pageLoading: Boolean(token) && token === pageLoadingToken && Boolean(pageLoading),
    pageError: token && token === pageErrorToken ? pageError : "",
    transcriptLoading: Boolean(token) && token === transcriptLoadingToken && Boolean(transcriptLoading),
    transcriptError: token && token === transcriptErrorToken ? transcriptError : "",
  };
}

export function readHistoryTranscript(payload) {
  if (!Array.isArray(payload)) throw new Error("The transcript service returned an invalid response.");
  return payload.filter((turn) => turn && typeof turn.id === "string" && turn.id.trim()
      && Number.isSafeInteger(turn.index) && turn.index >= 0
      && (turn.speaker === "candidate" || turn.speaker === "interviewer")
      && typeof turn.content === "string" && typeof turn.created_at === "string" && Number.isFinite(Date.parse(turn.created_at)))
    .sort((left, right) => left.index - right.index);
}

export function historyTranscriptStatus({ selected, loading, error, turns }) {
  if (!selected) return "unselected";
  if (loading) return "loading";
  if (error) return "error";
  return Array.isArray(turns) && turns.length ? "ready" : "empty";
}

export const HISTORY_PAGE_SIZE = 50;

export function createHistoryPaginationGate() {
  let generation = 0;
  let accountKey;
  return {
    begin(nextAccountKey) { accountKey = nextAccountKey; return ++generation; },
    invalidate() { generation += 1; accountKey = undefined; },
    isCurrent(requestId, currentAccountKey = accountKey) { return requestId === generation && currentAccountKey === accountKey; },
  };
}

export function readHistoryPage(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.items)
    || typeof payload.hasMore !== "boolean") throw new Error("The session history service returned an invalid page.");
  const items = payload.items.filter((session) => session && typeof session.id === "string" && session.id.trim()
    && typeof session.mode === "string" && typeof session.role === "string" && typeof session.status === "string"
    && typeof session.created_at === "string" && Number.isFinite(Date.parse(session.created_at)));
  let nextCursor = null;
  if (payload.hasMore) {
    const cursor = payload.nextCursor;
    if (!cursor || typeof cursor.id !== "string" || !cursor.id.trim() || typeof cursor.createdAt !== "string"
      || !Number.isFinite(Date.parse(cursor.createdAt)) || !items.length) {
      throw new Error("The session history cursor is invalid.");
    }
    nextCursor = { id: cursor.id, createdAt: cursor.createdAt };
  }
  return { items, hasMore: payload.hasMore, nextCursor };
}

export function mergeHistorySessions(existing, incoming) {
  const byId = new Map();
  for (const session of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    if (session && typeof session.id === "string" && session.id.trim()) byId.set(session.id, session);
  }
  return [...byId.values()].sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at) || right.id.localeCompare(left.id));
}

/** @param {string} apiBase @param {{id: string, createdAt: string} | null} [cursor] @param {number} [limit] */
export function historyPageUrl(apiBase, cursor = null, limit = HISTORY_PAGE_SIZE) {
  const params = new URLSearchParams({ limit: String(Math.max(1, Math.min(100, limit))) });
  if (cursor?.id && cursor?.createdAt) {
    params.set("beforeId", cursor.id);
    params.set("beforeCreatedAt", cursor.createdAt);
  }
  return `${apiBase}/api/sessions/history?${params.toString()}`;
}

/** Filters only the authenticated session records already loaded from the API. */
export function filterHistorySessions(sessions, { query = "", status = "all" } = {}) {
  const needle = typeof query === "string" ? query.trim().toLocaleLowerCase() : "";
  const requestedStatus = typeof status === "string" ? status.trim().toUpperCase() : "ALL";
  return (Array.isArray(sessions) ? sessions : []).filter((session) => {
    if (!session || typeof session !== "object") return false;
    const sessionStatus = typeof session.status === "string" ? session.status.toUpperCase() : "";
    if (requestedStatus !== "ALL" && sessionStatus !== requestedStatus) return false;
    if (!needle) return true;
    return [session.mode, session.role].some((value) => typeof value === "string" && value.toLocaleLowerCase().includes(needle));
  });
}
