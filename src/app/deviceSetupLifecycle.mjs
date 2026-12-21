/** Maximum time to wait for a browser device permission request. */
export const DEVICE_MEDIA_REQUEST_TIMEOUT_MS = 30_000;

/** Refresh optional device labels without keeping a successful media request busy. */
export function refreshDeviceInventoryInBackground(refreshDevices) {
  try {
    void Promise.resolve(refreshDevices()).catch(() => undefined);
  } catch {
    // Inventory refresh is advisory; a failure must not turn an acquired stream into a failed setup.
  }
}

/** Request supported browser voice processing as ideal constraints, preserving basic capture as fallback. */
export function microphoneCaptureConstraints(mediaDevices, deviceId = "") {
  let supported = {};
  try {
    const capabilities = mediaDevices?.getSupportedConstraints?.();
    if (capabilities && typeof capabilities === "object") supported = capabilities;
  } catch {
    // Older or restricted implementations still get a plain audio capture request.
  }
  const audio = {};
  if (typeof deviceId === "string" && deviceId.trim()) audio.deviceId = { exact: deviceId.trim() };
  for (const capability of ["echoCancellation", "noiseSuppression", "autoGainControl"]) {
    if (supported[capability] === true) audio[capability] = { ideal: true };
  }
  return { audio: Object.keys(audio).length ? audio : true, video: false };
}

function stopLateMediaStream(stream) {
  try { stream?.getTracks?.().forEach((track) => { try { track.stop(); } catch { /* Ignore a track already stopping. */ } }); } catch { /* Ignore malformed or already released streams. */ }
}

/** Bound browser permission/device acquisition and stop a stream that arrives after cancel or timeout. */
/**
 * @param {(constraints: MediaStreamConstraints) => Promise<MediaStream>} getUserMedia
 * @param {MediaStreamConstraints} constraints
 * @param {{ signal?: AbortSignal, timeoutMs?: number, setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout }} [options]
 * @returns {Promise<MediaStream>}
 */
export function acquireMediaStream(getUserMedia, constraints, {
  signal,
  timeoutMs = DEVICE_MEDIA_REQUEST_TIMEOUT_MS,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  if (typeof getUserMedia !== "function") return Promise.reject(new Error("Media device access is unavailable."));
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException("Media request canceled.", "AbortError"));

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout;
    const cleanup = () => {
      clearTimer(timeout);
      signal?.removeEventListener("abort", abortRequest);
    };
    const abortRequest = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(signal?.reason ?? new DOMException("Media request canceled.", "AbortError"));
    };
    timeout = setTimer(() => {
      if (settled) return;
      settled = true;
      cleanup();
      const error = new Error("The browser did not finish the device permission request.");
      error.name = "TimeoutError";
      reject(error);
    }, Math.max(1, timeoutMs));
    signal?.addEventListener("abort", abortRequest, { once: true });

    Promise.resolve().then(() => getUserMedia(constraints)).then((stream) => {
      if (settled) {
        stopLateMediaStream(stream);
        return;
      }
      settled = true;
      cleanup();
      resolve(stream);
    }, (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    });
  });
}

export function createDeviceRequestGeneration() {
  let sequence = 0;
  let activeGeneration = null;
  return {
    begin() {
      activeGeneration = ++sequence;
      return activeGeneration;
    },
    invalidate() {
      sequence += 1;
      activeGeneration = null;
    },
    isCurrent(generation) {
      return generation === activeGeneration;
    },
    finish(generation) {
      if (generation !== activeGeneration) return false;
      activeGeneration = null;
      return true;
    },
  };
}

/** Keep a live microphone meter valid after the permission-request generation finishes. */
export function isOwnedMicrophoneResource({ isMounted, stream, currentStream, context, currentContext }) {
  return Boolean(isMounted && stream && stream === currentStream && context && context === currentContext);
}

/** Return true only when a known active device is absent from a fresh enumeration. */
export function isKnownDeviceMissing(deviceId, devices) {
  return Boolean(deviceId && Array.isArray(devices) && !devices.some((device) => device.deviceId === deviceId));
}

/** Reject camera captures that cannot produce video frames before marking preview active. */
export function isUsableCameraStream(stream) {
  const track = stream?.getVideoTracks?.()[0];
  return Boolean(stream && stream.active !== false && track?.readyState === "live" && track.enabled !== false);
}

/** A display capture is usable only while at least one selected display video track is live. */
export function isUsableDisplayShareStream(stream) {
  return Boolean(stream && stream.active !== false && (stream.getVideoTracks?.() ?? []).some((track) => track.readyState === "live" && track.enabled !== false));
}

/** Stop every track from a display-only stream without touching camera or microphone streams. */
export function stopDisplayShareStream(stream) {
  stream?.getTracks?.().forEach((track) => track.stop());
}

/** Dispose a display stream that arrived after cancel, session change, or unmount. */
export function keepCurrentDisplayShareOrStop(stream, isCurrent) {
  if (isCurrent()) return true;
  stopDisplayShareStream(stream);
  return false;
}

export function displayShareFailureMessage(error) {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") return "Screen sharing was denied or canceled. Choose a screen or window in the browser picker and retry.";
  if (error?.name === "AbortError") return "Screen sharing was canceled. Choose a screen or window and try again.";
  if (error?.name === "NotFoundError") return "No shareable screen or window was found.";
  if (error?.name === "NotReadableError") return "The selected screen is unavailable. Close other screen-capture apps and retry.";
  return "Could not start screen sharing. Check browser permissions and try again.";
}

export async function resumeAudioContextWhileCurrent(context, stream, isCurrent) {
  await context.resume();
  const hasLiveAudioTrack = stream.getAudioTracks().some((track) => track.readyState !== "ended");
  if (isCurrent() && hasLiveAudioTrack) return true;
  stream.getTracks().forEach((track) => track.stop());
  try { await context.close(); } catch { /* The owner may already have closed it during unmount. */ }
  return false;
}

/** Report an interrupted microphone setup only while its owning UI is still mounted/current. */
export function audioResumeFailureNotice(isMounted, requestIsCurrent) {
  if (!isMounted || !requestIsCurrent) return "";
  return "The microphone stopped before setup finished. Check its connection or select another microphone, then retry.";
}
