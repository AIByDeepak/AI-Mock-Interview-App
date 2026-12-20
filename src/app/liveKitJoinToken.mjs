const LIVEKIT_CONFIGURATION_KEYS = Object.freeze(["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"]);

/** Derive actionable controls from transport state so reconnect never offers a no-op join. */
export function liveKitConnectionControls({ connecting, connected, reconnecting, ready, accessToken, sessionId }) {
  return {
    joinDisabled: Boolean(connecting || connected || reconnecting || !ready || !accessToken || !sessionId),
    joinLabel: connecting ? "Preparing voice room…" : reconnecting ? "Reconnecting…" : "Join voice room",
    showCancel: Boolean(connecting),
    showLeave: Boolean(connected || reconnecting),
  };
}

/** Read sanitized readiness only; never forward arbitrary server fields or credential values. */
export async function requestLiveKitReadiness({ apiBase, accessToken, signal, fetchImpl = fetch, timeoutMs = 12_000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  if (!accessToken) throw new Error("Sign in to check private voice room configuration.");
  const controller = new AbortController();
  let timedOut = false;
  const forwardAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) forwardAbort();
  else signal?.addEventListener("abort", forwardAbort, { once: true });
  const timeout = setTimer(() => { timedOut = true; controller.abort(); }, Math.max(1, timeoutMs));
  let response;
  try {
    response = await fetchImpl(`${apiBase}/api/voice/sessions/status`, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
  } catch (cause) {
    if (timedOut) throw new Error("LiveKit status check timed out. Check the backend connection and retry.");
    throw cause;
  } finally {
    clearTimer(timeout);
    signal?.removeEventListener("abort", forwardAbort);
  }
  if (response.status === 401) throw new Error("Your sign-in expired. Sign in again to check voice room configuration.");
  if (response.status !== 200 && response.status !== 503) {
    throw new Error(`Could not check voice room configuration (HTTP ${response.status}). Retry in a moment.`);
  }
  const payload = await response.json();
  const missingConfiguration = Array.isArray(payload?.missingConfiguration)
    ? LIVEKIT_CONFIGURATION_KEYS.filter((key) => payload.missingConfiguration.includes(key))
    : [];
  const invalidConfiguration = Array.isArray(payload?.invalidConfiguration)
    ? LIVEKIT_CONFIGURATION_KEYS.filter((key) => payload.invalidConfiguration.includes(key))
    : [];
  const configured = response.status === 200 && payload?.configured === true && payload?.status === "ready";
  return {
    configured,
    status: configured ? "ready" : "not_configured",
    missingConfiguration,
    invalidConfiguration,
  };
}

export async function requestLiveKitJoinToken({ apiBase, accessToken, sessionId, signal, fetchImpl = fetch }) {
  if (!accessToken) throw new Error("Sign in to start a private voice room.");
  if (!sessionId) throw new Error("Start a saved interview session before joining a voice room.");
  const response = await fetchImpl(`${apiBase}/api/voice/sessions/${encodeURIComponent(sessionId)}/token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Your sign-in expired. Sign in again to start the voice room.");
    if (response.status === 404) throw new Error("This saved interview session was not found for your account.");
    if (response.status === 503) throw new Error("LiveKit voice rooms are not configured yet. Ask an administrator to configure LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET.");
    throw new Error(`Could not prepare the voice room (HTTP ${response.status}). Retry in a moment.`);
  }
  const payload = await response.json();
  let serverUrl;
  try { serverUrl = new URL(payload.serverUrl); } catch { /* The server response is validated before SDK use. */ }
  const secureWebSocket = serverUrl?.protocol === "wss:";
  const localDevelopmentSocket = serverUrl?.protocol === "ws:" && ["localhost", "127.0.0.1", "[::1]"].includes(serverUrl.hostname);
  if (!serverUrl || (!secureWebSocket && !localDevelopmentSocket) || !serverUrl.hostname || serverUrl.username || serverUrl.password
    || typeof payload.participantToken !== "string" || !payload.participantToken.trim()
    || typeof payload.roomName !== "string" || !payload.roomName.trim()
    || !Number.isFinite(payload.expiresInSeconds) || payload.expiresInSeconds < 1 || payload.expiresInSeconds > 600) {
    throw new Error("The voice service returned an invalid join response.");
  }
  // Forward only the browser-required, short-lived join fields. Never pass through
  // accidental API keys, API secrets, or unrelated backend response properties.
  return {
    serverUrl: serverUrl.toString(),
    participantToken: payload.participantToken,
    roomName: payload.roomName,
    expiresInSeconds: payload.expiresInSeconds,
  };
}

/** Keeps one join attempt authoritative and aborts stale token requests on cancel/retry. */
export function createLiveKitJoinAttemptController(AbortControllerClass = AbortController) {
  let sequence = 0;
  let active = null;
  return {
    begin() {
      if (active) {
        active.controller.abort();
        active = null;
      }
      const id = ++sequence;
      const controller = new AbortControllerClass();
      active = { id, controller };
      return { id, signal: controller.signal };
    },
    isCurrent(id) {
      return active?.id === id;
    },
    cancel(id) {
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

/** Room teardown is best-effort so SDK cleanup errors never mask join/cancel state. */
export async function disconnectLiveKitRoomSafely(room) {
  if (!room || typeof room.disconnect !== "function") return;
  try { await room.disconnect(); } catch { /* The transport may already be disconnected. */ }
}
