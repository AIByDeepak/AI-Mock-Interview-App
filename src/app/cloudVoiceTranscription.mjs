export const MAX_CLOUD_AUDIO_BYTES = 25 * 1024 * 1024;

export async function transcribeCloudAudio({ apiBase, accessToken, sessionId, audio, fetchImpl = fetch }) {
  if (!accessToken) throw new Error("Sign in to use cloud transcription.");
  if (!sessionId) throw new Error("Start a saved interview session before using cloud transcription.");
  if (!audio || audio.size === 0) throw new Error("Record an answer before transcribing it.");
  if (audio.size > MAX_CLOUD_AUDIO_BYTES) throw new Error("This recording exceeds the 25 MB cloud transcription limit. Use browser speech input or record a shorter answer.");
  const form = new FormData();
  form.append("audio", audio, audio.name || "recording.webm");
  const response = await fetchImpl(`${apiBase}/api/voice/sessions/${encodeURIComponent(sessionId)}/transcription`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Your sign-in expired. Sign in again to transcribe this recording.");
    if (response.status === 404) throw new Error("This interview session was not found for your account.");
    if (response.status === 413) throw new Error("The recording exceeds the 25 MB transcription limit.");
    if (response.status === 415 || response.status === 422) throw new Error("Cloud transcription requires an OpenAI or Groq provider and a supported audio file.");
    if (response.status === 503) throw new Error("Activate an OpenAI or Groq key in AI Providers & API Keys to use cloud transcription.");
    throw new Error("Cloud transcription failed. Retry or switch to browser speech input.");
  }
  const result = await response.json();
  if (typeof result.text !== "string" || !result.text.trim()) throw new Error("The transcription service returned no text.");
  return result.text.trim();
}
