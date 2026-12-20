const ERROR_MESSAGE = "Fullscreen could not be changed. Use your browser controls or retry.";

/** Browser fullscreen lifecycle isolated for deterministic UI tests. */
export function createInterviewFullscreenController({ documentRef, getTarget, onState }) {
  let disposed = false;
  let pending = false;
  let error = "";
  let listening = false;

  const snapshot = () => {
    const target = getTarget();
    return {
      isFullscreen: Boolean(target && documentRef.fullscreenElement === target),
      supported: Boolean(target && typeof target.requestFullscreen === "function" && typeof documentRef.exitFullscreen === "function"),
      pending,
      error,
    };
  };
  const publish = () => { if (!disposed) onState(snapshot()); };
  const onChange = () => { pending = false; error = ""; publish(); };
  const onError = () => { pending = false; error = ERROR_MESSAGE; publish(); };

  return {
    start() {
      if (disposed || listening) return;
      listening = true;
      documentRef.addEventListener("fullscreenchange", onChange);
      documentRef.addEventListener("fullscreenerror", onError);
      publish();
    },
    async toggle() {
      if (disposed || pending) return;
      const target = getTarget();
      const entering = documentRef.fullscreenElement !== target;
      const action = entering ? target?.requestFullscreen : documentRef.exitFullscreen;
      if (typeof action !== "function") {
        error = "Fullscreen is not supported by this browser.";
        publish();
        return;
      }
      pending = true;
      error = "";
      publish();
      try {
        await action.call(entering ? target : documentRef);
        if (disposed) {
          if (documentRef.fullscreenElement === target) await documentRef.exitFullscreen().catch(() => undefined);
          return;
        }
        pending = false;
        publish();
      } catch {
        if (disposed) return;
        pending = false;
        error = ERROR_MESSAGE;
        publish();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (listening) {
        documentRef.removeEventListener("fullscreenchange", onChange);
        documentRef.removeEventListener("fullscreenerror", onError);
      }
      const target = getTarget();
      if (target && documentRef.fullscreenElement === target && typeof documentRef.exitFullscreen === "function") {
        void documentRef.exitFullscreen().catch(() => undefined);
      }
    },
  };
}
