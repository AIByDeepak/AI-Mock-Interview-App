/** Own one session-creation attempt and make delayed responses stale on navigation/logout. */
export function createInterviewStartRequestGate() {
  let sequence = 0;
  let active = null;
  return {
    /** @param {{ page?: string, token?: string }} [context] */
    begin(context = {}) {
      active?.controller.abort();
      const id = ++sequence;
      const controller = new AbortController();
      active = { id, controller, context };
      return { id, signal: controller.signal, context };
    },
    isCurrent(id) { return active?.id === id; },
    contextFor(id) { return active?.id === id ? active.context : null; },
    invalidate(id) {
      if (!active || (id !== undefined && active.id !== id)) return false;
      const current = active;
      active = null;
      sequence += 1;
      current.controller.abort();
      return true;
    },
    finish(id) {
      if (!active || active.id !== id) return false;
      active = null;
      return true;
    },
  };
}

/** Reject success-shaped session responses without an actual server-created session id. */
export function requireCreatedInterviewSessionId(payload) {
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("The session service returned an invalid session id. Check interview history before trying to start another session.");
  }
  return id;
}
