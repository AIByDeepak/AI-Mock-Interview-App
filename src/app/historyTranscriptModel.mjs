export function createHistoryTranscriptGate() {
  let generation = 0;
  return {
    begin() { generation += 1; return generation; },
    invalidate() { generation += 1; },
    isCurrent(request) { return request === generation; },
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
