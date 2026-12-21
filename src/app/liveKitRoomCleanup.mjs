/** Detach a LiveKit track's attached audio elements without surfacing SDK teardown errors. */
export function detachLiveKitAudioTrack(track) {
  if (!track || typeof track.detach !== "function") return;
  try {
    for (const element of track.detach() ?? []) element?.remove?.();
  } catch {
    // Room disconnect below remains the final SDK cleanup if a track is already gone.
  }
}

/** Distinguish an initial transport drop from a disconnect after a successful join. */
export function createLiveKitConnectionLifecycle() {
  let established = false;
  let disconnectedWhileJoining = false;
  let transportState = "joining";
  return {
    markDisconnected() {
      if (established) {
        transportState = "disconnected";
        return "established";
      }
      disconnectedWhileJoining = true;
      transportState = "disconnected";
      return "joining";
    },
    markReconnecting() {
      if (established) transportState = "reconnecting";
    },
    markReconnected() {
      if (!established) return false;
      transportState = "connected";
      return true;
    },
    markEstablished() {
      if (disconnectedWhileJoining) return false;
      established = true;
      transportState = "connected";
      return true;
    },
    isConnected() { return transportState === "connected"; },
  };
}

/** Ignore an async microphone toggle that finishes after room loss, replacement, or a newer action. */
export function canApplyLiveKitMicrophoneState({ roomIsCurrent, transportConnected, operationIsCurrent }) {
  return Boolean(roomIsCurrent && transportConnected && operationIsCurrent);
}

/** Release every audio element owned by one room and optionally clear its container. */
export function cleanupLiveKitRoomAudio(tracks, container) {
  if (tracks && typeof tracks[Symbol.iterator] === "function") {
    for (const track of tracks) detachLiveKitAudioTrack(track);
    tracks.clear?.();
  }
  try { container?.replaceChildren?.(); } catch { /* The container can already be detached during unmount. */ }
}
