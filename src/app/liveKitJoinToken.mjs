export async function requestLiveKitJoinToken({ apiBase, accessToken, sessionId, fetchImpl = fetch }) {
  if (!accessToken) throw new Error("Sign in to start a private voice room.");
  if (!sessionId) throw new Error("Start a saved interview session before joining a voice room.");
  const response = await fetchImpl(`${apiBase}/api/voice/sessions/${encodeURIComponent(sessionId)}/token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Your sign-in expired. Sign in again to start the voice room.");
    if (response.status === 404) throw new Error("This saved interview session was not found for your account.");
    if (response.status === 503) throw new Error("LiveKit voice rooms are not configured yet. Ask an administrator to configure LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET.");
    throw new Error(`Could not prepare the voice room (HTTP ${response.status}). Retry in a moment.`);
  }
  const payload = await response.json();
  if (typeof payload.serverUrl !== "string" || typeof payload.participantToken !== "string" || typeof payload.roomName !== "string") {
    throw new Error("The voice service returned an invalid join response.");
  }
  return payload;
}
