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

/**
 * Apply provider configuration and usage responses as soon as each one settles.
 * A slow quota response must not hide the provider list or its actionable state.
 */
export function observeProviderSettingsLoads({ providersPromise, usagePromise, isCurrent, onProviders, onUsage }) {
  const observe = (promise, callback) => Promise.resolve(promise).then(
    (value) => { if (isCurrent()) callback({ status: "fulfilled", value }); },
    (reason) => { if (isCurrent()) callback({ status: "rejected", reason }); },
  );
  return Promise.all([
    observe(providersPromise, onProviders),
    observe(usagePromise, onUsage),
  ]);
}
