import test from "node:test";
import assert from "node:assert/strict";
import { createLiveKitJoinAttemptController, disconnectLiveKitRoomSafely, liveKitConnectionControls, requestLiveKitJoinToken, requestLiveKitReadiness } from "./liveKitJoinToken.mjs";

test("reconnecting disables the no-op join action and exposes an explicit leave control", () => {
  assert.deepEqual(liveKitConnectionControls({ connecting: false, connected: false, reconnecting: true, ready: true, accessToken: "jwt", sessionId: "session" }), {
    joinDisabled: true,
    joinLabel: "Reconnecting…",
    showCancel: false,
    showLeave: true,
  });
  assert.deepEqual(liveKitConnectionControls({ connecting: true, connected: false, reconnecting: false, ready: true, accessToken: "jwt", sessionId: "session" }), {
    joinDisabled: true,
    joinLabel: "Preparing voice room…",
    showCancel: true,
    showLeave: false,
  });
});

test("requests authenticated LiveKit readiness and returns only sanitized setup names", async () => {
  let request;
  const signal = new AbortController().signal;
  const readiness = await requestLiveKitReadiness({
    apiBase: "https://api.example.test",
    accessToken: "user-jwt",
    signal,
    fetchImpl: async (url, init) => {
      request = { url, init };
      return { status: 503, json: async () => ({
        configured: false,
        status: "not_configured",
        missingConfiguration: ["LIVEKIT_API_SECRET", "UNKNOWN_KEY", "LIVEKIT_URL"],
        invalidConfiguration: ["LIVEKIT_API_KEY"],
        apiKey: "must-not-be-shown",
        apiSecret: "must-not-be-shown",
        message: "must-not-be-forwarded",
      }) };
    },
  });
  assert.equal(request.url, "https://api.example.test/api/voice/sessions/status");
  assert.equal(request.init.method, "GET");
  assert.equal(request.init.headers.Authorization, "Bearer user-jwt");
  assert.ok(request.init.signal instanceof AbortSignal);
  assert.notEqual(request.init.signal, signal, "the request uses a linked signal so its timeout can be canceled independently");
  assert.deepEqual(readiness, {
    configured: false,
    status: "not_configured",
    missingConfiguration: ["LIVEKIT_URL", "LIVEKIT_API_SECRET"],
    invalidConfiguration: ["LIVEKIT_API_KEY"],
  });
});

test("times out an unresponsive readiness check and clears its timer", async () => {
  let fireTimeout;
  let cleared = false;
  const check = requestLiveKitReadiness({
    apiBase: "",
    accessToken: "jwt",
    timeoutMs: 20,
    setTimer: (callback) => { fireTimeout = callback; return 7; },
    clearTimer: (id) => { assert.equal(id, 7); cleared = true; },
    fetchImpl: (_url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true })),
  });
  fireTimeout();
  await assert.rejects(check, /status check timed out/);
  assert.equal(cleared, true);
});

test("readiness timeout forwards caller cancellation to the in-flight request", async () => {
  const caller = new AbortController();
  let requestSignal;
  const check = requestLiveKitReadiness({
    apiBase: "",
    accessToken: "jwt",
    signal: caller.signal,
    setTimer: () => 1,
    clearTimer() {},
    fetchImpl: (_url, init) => {
      requestSignal = init.signal;
      return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
    },
  });
  caller.abort();
  await assert.rejects(check, /aborted/);
  assert.equal(requestSignal.aborted, true);
});

test("accepts only a configured ready response and rejects unauthenticated readiness checks", async () => {
  const readiness = await requestLiveKitReadiness({
    apiBase: "",
    accessToken: "jwt",
    fetchImpl: async () => ({ status: 200, json: async () => ({ configured: true, status: "ready", apiSecret: "ignored" }) }),
  });
  assert.deepEqual(readiness, { configured: true, status: "ready", missingConfiguration: [], invalidConfiguration: [] });
  await assert.rejects(requestLiveKitReadiness({ apiBase: "", accessToken: "", fetchImpl: async () => { throw new Error("must not fetch"); } }), /Sign in/);
  await assert.rejects(requestLiveKitReadiness({ apiBase: "", accessToken: "jwt", fetchImpl: async () => ({ status: 401, json: async () => ({}) }) }), /sign-in expired/);
});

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
  assert.equal(response.serverUrl, "ws://localhost:7880/");
});

test("forwards only browser-required fields and never exposes server API credentials", async () => {
  const response = await requestLiveKitJoinToken({
    apiBase: "",
    accessToken: "user-jwt",
    sessionId: "session",
    fetchImpl: async () => ({ ok: true, json: async () => ({
      serverUrl: "wss://voice.example.test",
      participantToken: "short-lived-room-token",
      roomName: "server-assigned-room",
      expiresInSeconds: 600,
      apiKey: "must-not-reach-client",
      apiSecret: "must-not-reach-client",
      debug: "must-not-reach-client",
    }) }),
  });
  assert.deepEqual(Object.keys(response).sort(), ["expiresInSeconds", "participantToken", "roomName", "serverUrl"]);
  assert.equal("apiKey" in response, false);
  assert.equal("apiSecret" in response, false);
});

test("cancels stale join token attempts without allowing them to finish a replacement", () => {
  const attempts = createLiveKitJoinAttemptController();
  const first = attempts.begin();
  assert.equal(attempts.isCurrent(first.id), true);
  const second = attempts.begin();
  assert.equal(first.signal.aborted, true);
  assert.equal(attempts.isCurrent(first.id), false);
  assert.equal(attempts.finish(first.id), false);
  assert.equal(attempts.isCurrent(second.id), true);
  assert.equal(attempts.cancel(second.id), true);
  assert.equal(second.signal.aborted, true);
  assert.equal(attempts.finish(second.id), false);
});

test("safe room teardown absorbs SDK disconnect errors", async () => {
  await assert.doesNotReject(disconnectLiveKitRoomSafely({ disconnect: async () => { throw new Error("already disconnected"); } }));
  await assert.doesNotReject(disconnectLiveKitRoomSafely(null));
});
