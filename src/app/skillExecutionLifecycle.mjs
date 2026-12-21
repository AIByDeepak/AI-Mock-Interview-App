/** Keeps skill result updates scoped to the latest selected workflow request. */
export function createSkillExecutionLifecycle() {
  let sequence = 0;
  let active = null;

  return {
    begin() {
      active?.controller.abort();
      const controller = new AbortController();
      const generation = ++sequence;
      active = { controller, generation };
      return { generation, signal: controller.signal };
    },
    invalidate() {
      sequence += 1;
      active?.controller.abort();
      active = null;
    },
    isCurrent(generation) {
      return active?.generation === generation && sequence === generation;
    },
    finish(generation) {
      if (active?.generation !== generation || sequence !== generation) return false;
      active = null;
      return true;
    },
  };
}

/** Keep in-flight state and generated content private to the account that ran it. */
export function skillAccountExecutionView({ token, loading, loadingToken, result, resultToken, error = "", errorToken = "" }) {
  return {
    loading: Boolean(token) && token === loadingToken && Boolean(loading),
    result: token && token === resultToken ? result : "",
    error: !errorToken || token === errorToken ? error : "",
  };
}
