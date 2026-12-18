import test from "node:test";
import assert from "node:assert/strict";
import { requestLiveKitJoinToken } from "./liveKitJoinToken.mjs";

test("requests a session-scoped token with the signed-in bearer and no client room name", async () => {
  let request;
  const result = await requestLiveKitJoinToken({
    apiBase: "https://api.example.test",
    accessToken: "user-jwt",
    sessionId: "owned-session-id",
    fetchImpl: async (url, init) => {
      request = { url, init };
      return { ok: true, json: async () => ({ serverUrl: "wss://voice.example.test", participantToken: "signed-token", roomName: "interviewos-room", expiresInSeconds: 600 }) };
    },
  });
  assert.equal(request.url, "https://api.example.test/api/voice/sessions/owned-session-id/token");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.Authorization, "Bearer user-jwt");
  assert.equal("body" in request.init, false);
  assert.equal(result.roomName, "interviewos-room");
});

test("shows explicit setup guidance when the server has no LiveKit credentials", async () => {
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: "user-jwt",
    sessionId: "session",
    fetchImpl: async () => ({ ok: false, status: 503 }),
  }), /LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET/);
});

test("rejects unauthenticated and foreign sessions with recoverable messages", async () => {
  await assert.rejects(requestLiveKitJoinToken({ apiBase: "", accessToken: "", sessionId: "session", fetchImpl: async () => { throw new Error("must not fetch"); } }), /Sign in/);
  await assert.rejects(requestLiveKitJoinToken({ apiBase: "", accessToken: "jwt", sessionId: "foreign", fetchImpl: async () => ({ ok: false, status: 404 }) }), /not found for your account/);
});

test("forwards an abort signal and validates the short-lived SDK credentials before use", async () => {
  const controller = new AbortController();
  let request;
  await requestLiveKitJoinToken({
    apiBase: "https://api.example.test",
    accessToken: "user-jwt",
    sessionId: "owned-session",
    signal: controller.signal,
    fetchImpl: async (_url, init) => {
      request = init;
      return { ok: true, json: async () => ({ serverUrl: "wss://voice.example.test", participantToken: "signed-token", roomName: "session-room", expiresInSeconds: 600 }) };
    },
  });
  assert.equal(request.signal, controller.signal);
});

test("rejects malformed, insecurely credentialed, or unexpectedly long-lived room payloads", async () => {
  for (const payload of [
    { serverUrl: "https://voice.example.test", participantToken: "token", roomName: "room", expiresInSeconds: 600 },
    { serverUrl: "ws://voice.example.test", participantToken: "token", roomName: "room", expiresInSeconds: 600 },
    { serverUrl: "wss://user:secret@voice.example.test", participantToken: "token", roomName: "room", expiresInSeconds: 600 },
    { serverUrl: "wss://voice.example.test", participantToken: "token", roomName: "room", expiresInSeconds: 3600 },
  ]) {
    await assert.rejects(requestLiveKitJoinToken({
      apiBase: "",
      accessToken: "user-jwt",
      sessionId: "owned-session",
      fetchImpl: async () => ({ ok: true, json: async () => payload }),
    }), /invalid join response/);
  }
});

test("allows plain WebSocket only for local development servers", async () => {
  const response = await requestLiveKitJoinToken({
    apiBase: "",
    accessToken: "user-jwt",
    sessionId: "local-session",
    fetchImpl: async () => ({ ok: true, json: async () => ({ serverUrl: "ws://localhost:7880", participantToken: "test-token", roomName: "local-room", expiresInSeconds: 600 }) }),
  });
  assert.equal(response.serverUrl, "ws://localhost:7880");
});
