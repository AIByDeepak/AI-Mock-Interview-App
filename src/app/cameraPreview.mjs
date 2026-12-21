const DEFAULT_FRAME_TIMEOUT_MS = 1800;

/** Ignore out-of-order enumerateDevices results after a newer devicechange scan begins. */
export function createMediaDeviceEnumerationGuard() {
  let generation = 0;
  return {
    begin() { generation += 1; return generation; },
    isCurrent(requestId) { return requestId === generation; },
    invalidate() { generation += 1; },
  };
}

/** Attach a local camera stream and report preview states without requesting permissions. */
export function attachCameraPreview(video, stream, report, options = {}) {
  const { setTimer = setTimeout, clearTimer = clearTimeout, frameTimeoutMs = DEFAULT_FRAME_TIMEOUT_MS, onReady = () => {} } = options;
  let disposed = false;
  let watchdog = null;
  let frameCallback = null;
  let freshPlaybackObserved = false;
  let hasReportedStatus = false;
  let lastReportedStatus = "";
  const track = stream?.getVideoTracks?.()[0] ?? null;
  const cleanupFns = [];
  const listen = (target, name, fn) => {
    target?.addEventListener?.(name, fn);
    cleanupFns.push(() => target?.removeEventListener?.(name, fn));
  };
  const notify = (message) => {
    // A frame callback can run for every rendered frame. Only publish actual
    // readiness transitions so camera frames do not repeatedly overwrite a
    // separate device error/status owned by the component.
    if (disposed || (hasReportedStatus && lastReportedStatus === message)) return;
    hasReportedStatus = true;
    lastReportedStatus = message;
    report(message);
    onReady(message === "");
  };
  const cancelWatchdog = () => { if (watchdog !== null) clearTimer(watchdog); watchdog = null; };
  const stopFrameLoop = () => {
    if (frameCallback !== null && typeof video.cancelVideoFrameCallback === "function") video.cancelVideoFrameCallback(frameCallback);
    frameCallback = null;
  };
  const scheduleWatchdog = () => {
    cancelWatchdog();
    watchdog = setTimer(() => {
      watchdog = null;
      if (disposed) return;
      if (track?.readyState !== "live") notify("Camera stopped. Restart the camera to continue.");
      else if (track?.muted) notify("Camera is temporarily muted. Check the camera or select another device.");
      else notify("Camera is connected but no preview frame arrived. Restart the camera or choose another device.");
    }, frameTimeoutMs);
  };
  const dimensionsReady = () => video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
  const inspect = () => {
    if (disposed) return;
    if (!track || track.readyState !== "live" || stream?.active === false) {
      notify("Camera stream is inactive. Restart the camera to continue.");
      return;
    }
    if (!track.enabled) {
      notify("Camera track is disabled. Restart the camera to continue.");
      return;
    }
    if (track.muted) {
      notify("Camera is temporarily muted. Check the camera or select another device.");
      return;
    }
    if (typeof video.requestVideoFrameCallback !== "function") {
      if (freshPlaybackObserved && dimensionsReady()) {
        cancelWatchdog();
        notify("");
      } else {
        scheduleWatchdog();
      }
      return;
    }
    scheduleWatchdog();
  };
  const onFrame = () => {
    frameCallback = null;
    if (disposed) return;
    if (track?.readyState === "live" && track.enabled && !track.muted && dimensionsReady()) {
      cancelWatchdog();
      notify("");
    }
    if (typeof video.requestVideoFrameCallback === "function") frameCallback = video.requestVideoFrameCallback(onFrame);
  };
  const onLoadedData = () => { freshPlaybackObserved = true; inspect(); };
  const onPlaying = () => { freshPlaybackObserved = true; inspect(); };
  const onMuted = () => notify("Camera is temporarily muted. Check the camera or select another device.");
  const onUnmuted = () => inspect();
  const onEnded = () => notify("Camera stopped. Restart the camera to continue.");
  const onInactive = () => notify("Camera stream became inactive. Restart the camera to continue.");
  const onWaiting = () => scheduleWatchdog();
  const onError = () => notify("Camera preview failed. Restart the camera or choose another device.");

  if (!video || !stream || !track) {
    notify("No camera video track is available. Choose another camera and retry.");
    return () => {};
  }

  try {
    video.muted = true;
    video.autoplay = true;
    video.playsInline = true;
  } catch {
    notify("Could not attach the camera preview. Restart the camera and retry.");
    return () => {};
  }

  listen(video, "loadedmetadata", inspect);
  listen(video, "loadeddata", onLoadedData);
  listen(video, "playing", onPlaying);
  listen(video, "waiting", onWaiting);
  listen(video, "stalled", onWaiting);
  listen(video, "error", onError);
  listen(track, "mute", onMuted);
  listen(track, "unmute", onUnmuted);
  listen(track, "ended", onEnded);
  listen(stream, "inactive", onInactive);

  try {
    video.srcObject = stream;
  } catch {
    notify("Could not attach the camera preview. Restart the camera and retry.");
    cleanupFns.forEach((cleanup) => cleanup());
    return () => {};
  }

  if (typeof video.requestVideoFrameCallback === "function") frameCallback = video.requestVideoFrameCallback(onFrame);
  inspect();
  try {
    const result = video.play?.();
    if (result && typeof result.catch === "function") result.catch(() => notify("Camera preview could not start. Check browser permissions and retry."));
  } catch {
    notify("Camera preview could not start. Check browser permissions and retry.");
  }

  return () => {
    if (disposed) return;
    disposed = true;
    cancelWatchdog();
    stopFrameLoop();
    cleanupFns.forEach((cleanup) => cleanup());
    if (video.srcObject === stream) {
      try { video.pause?.(); } catch { /* the media element may already be detached */ }
      try { video.srcObject = null; } catch { /* teardown should remain best-effort */ }
    }
  };
}
