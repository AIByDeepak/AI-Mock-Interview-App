/** Finish AudioContext resume only while the component still owns the microphone stream. */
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

/** Return true only when a known active device is absent from a fresh enumeration. */
export function isKnownDeviceMissing(deviceId, devices) {
  return Boolean(deviceId && Array.isArray(devices) && !devices.some((device) => device.deviceId === deviceId));
}

/** Reject camera captures that cannot produce video frames before marking preview active. */
export function isUsableCameraStream(stream) {
  const track = stream?.getVideoTracks?.()[0];
  return Boolean(stream && stream.active !== false && track?.readyState === "live" && track.enabled !== false);
}

export async function resumeAudioContextWhileCurrent(context, stream, isCurrent) {
  await context.resume();
  const hasLiveAudioTrack = stream.getAudioTracks().some((track) => track.readyState !== "ended");
  if (isCurrent() && hasLiveAudioTrack) return true;
  stream.getTracks().forEach((track) => track.stop());
  try { await context.close(); } catch { /* The owner may already have closed it during unmount. */ }
  return false;
}
