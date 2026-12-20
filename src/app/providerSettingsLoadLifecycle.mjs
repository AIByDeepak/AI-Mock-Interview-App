/** Abort and invalidate stale provider/usage loads across selection changes and unmounts. */
export function createProviderSettingsLoadLifecycle() {
  let generation = 0;
  let activeController = null;

  return {
    begin() {
      activeController?.abort();
      activeController = new AbortController();
      const current = ++generation;
      return { generation: current, signal: activeController.signal };
    },
    invalidate() {
      generation += 1;
      activeController?.abort();
      activeController = null;
    },
    isCurrent(candidate) {
      return candidate === generation && activeController !== null;
    },
    finish(candidate) {
      if (candidate !== generation || activeController === null) return false;
      activeController = null;
      return true;
    },
  };
}
