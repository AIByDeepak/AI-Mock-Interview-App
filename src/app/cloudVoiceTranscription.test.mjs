import test from "node:test";
import assert from "node:assert/strict";
import { CLOUD_TRANSCRIPTION_REQUEST_TIMEOUT_MS, MAX_CLOUD_AUDIO_BYTES, transcribeCloudAudio } from "./cloudVoiceTranscription.mjs";

const audio = () => new Blob(["spoken answer"], { type: "audio/webm" });

test("uploads a recording only to the session scoped authenticated endpoint", async () => {
  let request;
  const text = await transcribeCloudAudio({
    apiBase: "https://api.example.test", accessToken: "jwt", sessionId: "session/1", audio: audio(),
    fetchImpl: async (url, options) => { request = { url, options }; return Response.json({ text: "  Hello interviewer. " }); },
  });
  assert.equal(text, "Hello interviewer.");
  assert.equal(request.url, "https://api.example.test/api/voice/sessions/session%2F1/transcription");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.Authorization, "Bearer jwt");
  assert.equal(CLOUD_TRANSCRIPTION_REQUEST_TIMEOUT_MS, 75_000);
  assert.ok(request.options.body instanceof FormData);
  assert.equal(request.options.body.has("audio"), true);
});

test("enforces the file limit before sending and explains missing provider setup", async () => {
  let called = false;
  const oversized = { size: MAX_CLOUD_AUDIO_BYTES + 1 };
  await assert.rejects(transcribeCloudAudio({ apiBase: "", accessToken: "jwt", sessionId: "s", audio: oversized,
    fetchImpl: async () => { called = true; } }), /25 MB/);
  assert.equal(called, false);
  await assert.rejects(transcribeCloudAudio({ apiBase: "", accessToken: "jwt", sessionId: "s", audio: audio(),
    fetchImpl: async () => Response.json({ detail: "Activate an OpenAI or Groq key in AI Providers & API Keys to use cloud transcription." }, { status: 503 }) }), /OpenAI or Groq/);
});

test("keeps authentication and tenant failures explicit", async () => {
  await assert.rejects(transcribeCloudAudio({ apiBase: "", accessToken: "", sessionId: "s", audio: audio() }), /Sign in/);
  await assert.rejects(transcribeCloudAudio({ apiBase: "", accessToken: "jwt", sessionId: "s", audio: audio(),
    fetchImpl: async () => Response.json({ detail: "Interview session not found" }, { status: 404 }) }), /Interview session not found/);
});

test("transcription times out a hung upload and exposes retry guidance", async () => {
  await assert.rejects(transcribeCloudAudio({ apiBase: "", accessToken: "jwt", sessionId: "s", audio: audio(), timeoutMs: 5,
    fetchImpl: (_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
    }) }), /timed out.*Retry or check the API connection/i);
});
