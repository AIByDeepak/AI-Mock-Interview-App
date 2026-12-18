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
  return payload;
}
