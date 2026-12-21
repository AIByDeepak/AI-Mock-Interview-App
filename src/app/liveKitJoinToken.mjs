const LIVEKIT_CONFIGURATION_KEYS = Object.freeze(["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"]);

function safeConfigurationNames(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
  const reported = [payload.missingConfiguration, payload.invalidConfiguration]
    .filter(Array.isArray)
    .flat();
  const detail = typeof payload.detail === "string" ? payload.detail : "";
  return LIVEKIT_CONFIGURATION_KEYS.filter((key) => reported.includes(key) || detail.includes(key));
}

async function readJsonObject(response, message) {
  try {
    const payload = await response.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid payload");
    return payload;
  } catch {
    throw new Error(message);
  }
}

function readJwtJson(segment) {
  if (typeof segment !== "string" || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  try {
    const base64 = segment.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const bytes = Uint8Array.from(globalThis.atob(padded), (character) => character.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
  } catch {
    return null;
  }
}

function expectedRoomForSession(sessionId) {
  const normalized = typeof sessionId === "string" ? sessionId.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(normalized)) return "";
  return `interviewos-${normalized.replaceAll("-", "")}`;
}

function authenticatedOwnerId(accessToken) {
  if (typeof accessToken !== "string") return "";
  const parts = accessToken.split(".");
  const claims = parts.length === 3 ? readJwtJson(parts[1]) : null;
  const subject = typeof claims?.sub === "string" ? claims.sub.toLowerCase() : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(subject) ? subject : "";
}

// This checks the JWT envelope and account/room grants before passing it to the SDK.
// Cryptographic signature verification remains with LiveKit; the signing secret is server-only.
function validSignedRoomToken(token, { roomName, participantIdentity, expiresInSeconds, nowSeconds }) {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[2] || !/^[A-Za-z0-9_-]+$/.test(parts[2])) return false;
  const header = readJwtJson(parts[0]);
  const claims = readJwtJson(parts[1]);
  if (!header || !claims || header.alg !== "HS256" || (header.typ !== undefined && header.typ !== "JWT")) return false;
  if (typeof claims.iss !== "string" || !claims.iss.trim()) return false;
  if (claims.sub !== participantIdentity) return false;
  if (!claims.video || typeof claims.video !== "object" || Array.isArray(claims.video)
    || claims.video.roomJoin !== true || claims.video.room !== roomName) return false;
  if (!Number.isSafeInteger(claims.exp) || claims.exp <= nowSeconds - 60
    || claims.exp > nowSeconds + expiresInSeconds + 60) return false;
  if (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > nowSeconds + 60)) return false;
  return true;
}

/** Derive actionable controls from transport state so reconnect never offers a no-op join. */
export function liveKitConnectionControls({ connecting, tokenIssued = false, connected, reconnecting, retryable = false, ready, accessToken, sessionId }) {
  return {
    joinDisabled: Boolean(connecting || connected || reconnecting || !ready || !accessToken || !sessionId),
    joinLabel: reconnecting ? "Reconnecting…" : connecting ? tokenIssued ? "Join token issued · connecting…" : "Requesting room token…" : retryable ? "Retry voice room connection" : "Join voice room",
    showCancel: Boolean(connecting),
    showLeave: Boolean(connected || reconnecting),
  };
}

/** Report transport state only after the LiveKit SDK has confirmed the room connection. */
export function liveKitRoomStatusLabel({ connecting, tokenIssued = false, connected, reconnecting, error = "", ready, accessToken }) {
  if (reconnecting) return "Reconnecting";
  if (connected) return "Connected";
  if (connecting) return tokenIssued ? "Join token issued · room connecting" : "Requesting join token";
  if (error) return "Connection failed · retry available";
  if (!accessToken) return "Sign-in required";
  if (!ready) return "LiveKit configuration not ready";
  return "Not connected";
}

/** Read sanitized readiness only; never forward arbitrary server fields or credential values. */
export async function requestLiveKitReadiness({ apiBase, accessToken, signal, fetchImpl = fetch, timeoutMs = 12_000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  if (!accessToken) throw new Error("Sign in to check private voice room configuration.");
  if (signal?.aborted) throw signal.reason ?? new DOMException("LiveKit status check canceled.", "AbortError");
  const controller = new AbortController();
  let timedOut = false;
  let rejectAbort;
  let rejectTimeout;
  const canceled = new Promise((_, reject) => { rejectAbort = reject; });
  const timedOutPromise = new Promise((_, reject) => { rejectTimeout = reject; });
  const onAbort = () => {
    const reason = signal?.reason ?? new DOMException("LiveKit status check canceled.", "AbortError");
    controller.abort(reason);
    rejectAbort(reason);
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  const timeout = setTimer(() => {
    timedOut = true;
    const error = new Error("LiveKit status check timed out. Check the backend connection and retry.");
    controller.abort(error);
    rejectTimeout(error);
  }, Math.max(1, timeoutMs));
  try {
    return await Promise.race([
      (async () => {
        const response = await fetchImpl(`${apiBase}/api/voice/sessions/status`, {
          method: "GET",
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        });
        if (response.status === 401) throw new Error("Your sign-in expired. Sign in again to check voice room configuration.");
        if (response.status !== 200 && response.status !== 503) {
          throw new Error(`Could not check voice room configuration (HTTP ${response.status}). Retry in a moment.`);
        }
        const payload = await readJsonObject(response, "LiveKit status returned an invalid response. Retry the configuration check.");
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
      })(),
      canceled,
      timedOutPromise,
    ]);
  } catch (cause) {
    if (timedOut) throw new Error("LiveKit status check timed out. Check the backend connection and retry.");
    throw cause;
  } finally {
    clearTimer(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

export async function requestLiveKitJoinToken({ apiBase, accessToken, sessionId, signal, fetchImpl = fetch, timeoutMs = 12_000, setTimer = setTimeout, clearTimer = clearTimeout, nowSeconds = Math.floor(Date.now() / 1000) }) {
  if (!accessToken) throw new Error("Sign in to start a private voice room.");
  if (!sessionId) throw new Error("Start a saved interview session before joining a voice room.");
  const ownerId = authenticatedOwnerId(accessToken);
  if (!ownerId) throw new Error("Your sign-in token is invalid. Sign in again before joining a voice room.");
  const expectedRoomName = expectedRoomForSession(sessionId);
  if (!expectedRoomName) throw new Error("The saved interview session identifier is invalid. Start a new interview before joining a voice room.");
  const controller = new AbortController();
  let timedOut = false;
  const forwardAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) forwardAbort();
  else signal?.addEventListener("abort", forwardAbort, { once: true });
  const timeout = setTimer(() => { timedOut = true; controller.abort(); }, Math.max(1, timeoutMs));
  try {
    const response = await fetchImpl(`${apiBase}/api/voice/sessions/${encodeURIComponent(sessionId)}/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401) throw new Error("Your sign-in expired. Sign in again to start the voice room.");
      if (response.status === 403) throw new Error("This account is not allowed to join the private voice room.");
      if (response.status === 404) throw new Error("This saved interview session was not found for your account.");
      if (response.status === 503) {
        let payload = null;
        try { payload = await readJsonObject(response, ""); } catch { /* The status check below remains an actionable retry path. */ }
        const names = safeConfigurationNames(payload);
        if (names.length) throw new Error(`LiveKit backend configuration needs attention: ${names.join(", ")}. Secret values stay on the server. Retry the status check after an administrator updates and redeploys the backend.`);
        throw new Error("LiveKit is unavailable or its backend configuration changed. Retry the status check; an administrator may need to update the backend environment and redeploy.");
      }
      throw new Error(`Could not prepare the voice room (HTTP ${response.status}). Retry in a moment.`);
    }
    const payload = await readJsonObject(response, "The voice service returned an invalid join response.");
    let serverUrl;
    try { serverUrl = new URL(payload.serverUrl); } catch { /* The server response is validated before SDK use. */ }
    const secureWebSocket = serverUrl?.protocol === "wss:";
    const localDevelopmentSocket = serverUrl?.protocol === "ws:" && ["localhost", "127.0.0.1", "[::1]"].includes(serverUrl.hostname);
    if (!serverUrl || (!secureWebSocket && !localDevelopmentSocket) || !serverUrl.hostname || serverUrl.username || serverUrl.password
      || typeof payload.participantToken !== "string" || !payload.participantToken.trim()
      || payload.roomName !== expectedRoomName
      || !Number.isSafeInteger(payload.expiresInSeconds) || payload.expiresInSeconds < 1 || payload.expiresInSeconds > 600
      || !validSignedRoomToken(payload.participantToken, { roomName: expectedRoomName, participantIdentity: `candidate-${ownerId}`, expiresInSeconds: payload.expiresInSeconds, nowSeconds })) {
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
  } catch (cause) {
    if (timedOut) throw new Error("Voice room token request timed out. Check the backend connection and retry.");
    throw cause;
  } finally {
    clearTimer(timeout);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

/** Bound a LiveKit SDK connect call and disconnect if it resolves after timeout/cancel. */
/**
 * @param {{ connect: (serverUrl: string, participantToken: string) => Promise<unknown>, disconnect?: () => Promise<unknown> }} room
 * @param {string} serverUrl
 * @param {string} participantToken
 * @param {{ signal?: AbortSignal, timeoutMs?: number, setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout }} [options]
 * @returns {Promise<void>}
 */
export function connectLiveKitRoomWithDeadline(room, serverUrl, participantToken, {
  signal,
  timeoutMs = 20_000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  if (!room || typeof room.connect !== "function") return Promise.reject(new Error("Voice room transport is unavailable."));
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException("Voice room connection canceled.", "AbortError"));

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout;
    const cleanup = () => {
      clearTimer(timeout);
      signal?.removeEventListener("abort", abortConnection);
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      void disconnectLiveKitRoomSafely(room);
      reject(error);
    };
    const abortConnection = () => fail(signal?.reason ?? new DOMException("Voice room connection canceled.", "AbortError"));
    timeout = setTimer(() => {
      const error = new Error("Voice room connection timed out. Check the network and LiveKit service, then retry.");
      error.name = "TimeoutError";
      fail(error);
    }, Math.max(1, timeoutMs));
    signal?.addEventListener("abort", abortConnection, { once: true });

    Promise.resolve().then(() => settled ? undefined : room.connect(serverUrl, participantToken)).then(() => {
      if (settled) {
        void disconnectLiveKitRoomSafely(room);
        return;
      }
      settled = true;
      cleanup();
      resolve();
    }, (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      // A rejected SDK connect may still have opened part of the transport. Keep
      // the same best-effort teardown guarantee as timeout and cancellation.
      void disconnectLiveKitRoomSafely(room);
      reject(error);
    });
  });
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
