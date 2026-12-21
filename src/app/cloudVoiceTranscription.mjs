import { requestAuthenticatedJson } from "./providerRequest.mjs";

export const MAX_CLOUD_AUDIO_BYTES = 25 * 1024 * 1024;
export const CLOUD_TRANSCRIPTION_REQUEST_TIMEOUT_MS = 75_000;

export async function transcribeCloudAudio({ apiBase, accessToken, sessionId, audio, fetchImpl = fetch, timeoutMs = CLOUD_TRANSCRIPTION_REQUEST_TIMEOUT_MS }) {
  if (!accessToken) throw new Error("Sign in to use cloud transcription.");
  if (!sessionId) throw new Error("Start a saved interview session before using cloud transcription.");
  if (!audio || audio.size === 0) throw new Error("Record an answer before transcribing it.");
  if (audio.size > MAX_CLOUD_AUDIO_BYTES) throw new Error("This recording exceeds the 25 MB cloud transcription limit. Use browser speech input or record a shorter answer.");
  const form = new FormData();
  form.append("audio", audio, audio.name || "recording.webm");
  const result = await requestAuthenticatedJson(fetchImpl, `${apiBase}/api/voice/sessions/${encodeURIComponent(sessionId)}/transcription`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  }, () => {}, timeoutMs);
  if (typeof result.text !== "string" || !result.text.trim()) throw new Error("The transcription service returned no text.");
  return result.text.trim();
}
