import test from "node:test";
import assert from "node:assert/strict";
import { connectLiveKitRoomWithDeadline, createLiveKitJoinAttemptController, disconnectLiveKitRoomSafely, liveKitConnectionControls, liveKitRoomStatusLabel, requestLiveKitJoinToken, requestLiveKitReadiness } from "./liveKitJoinToken.mjs";

const SESSION_ID = "df507f79-93b4-4898-b0f0-13ea46e4ae67";
const ROOM_NAME = `interviewos-${SESSION_ID.replaceAll("-", "")}`;
const OWNER_ID = "29b7a6c2-133e-4ce1-9657-d76d9a916d38";
const PARTICIPANT_ID = `candidate-${OWNER_ID}`;

function base64url(value) { return Buffer.from(JSON.stringify(value)).toString("base64url"); }
function userAccessToken(subject = OWNER_ID) { return [base64url({ alg: "HS256", typ: "JWT" }), base64url({ sub: subject }), "user-signature"].join("."); }

function participantToken({ header = {}, claims = {}, nowSeconds = Math.floor(Date.now() / 1000) } = {}) {
  return [
    base64url({ alg: "HS256", typ: "JWT", ...header }),
    base64url({ iss: "test-api-key", sub: PARTICIPANT_ID, exp: nowSeconds + 600, video: { roomJoin: true, room: ROOM_NAME }, ...claims }),
    "synthetic-signature",
  ].join(".");
}

function joinPayload(overrides = {}, tokenOptions = {}) {
  return {
    serverUrl: "wss://voice.example.test",
    participantToken: participantToken(tokenOptions),
    roomName: ROOM_NAME,
    expiresInSeconds: 600,
    ...overrides,
  };
}

test("reconnecting disables the no-op join action and exposes an explicit leave control", () => {
  assert.deepEqual(liveKitConnectionControls({ connecting: false, connected: false, reconnecting: true, ready: true, accessToken: "jwt", sessionId: "session" }), {
    joinDisabled: true,
    joinLabel: "Reconnecting…",
    showCancel: false,
    showLeave: true,
  });
  assert.deepEqual(liveKitConnectionControls({ connecting: true, connected: false, reconnecting: false, ready: true, accessToken: "jwt", sessionId: "session" }), {
    joinDisabled: true,
    joinLabel: "Requesting room token…",
    showCancel: true,
    showLeave: false,
  });
  assert.deepEqual(liveKitConnectionControls({ connecting: true, tokenIssued: true, connected: false, reconnecting: false, ready: true, accessToken: "jwt", sessionId: "session" }), {
    joinDisabled: true,
    joinLabel: "Join token issued · connecting…",
    showCancel: true,
    showLeave: false,
  });
  assert.deepEqual(liveKitConnectionControls({ connecting: false, connected: false, reconnecting: false, retryable: true, ready: true, accessToken: "jwt", sessionId: "session" }), {
    joinDisabled: false,
    joinLabel: "Retry voice room connection",
    showCancel: false,
    showLeave: false,
  });
});

test("keeps configuration, token issuance, room connection and failure as distinct states", () => {
  const base = { connecting: false, tokenIssued: false, connected: false, reconnecting: false, error: "", ready: true, accessToken: "jwt" };
  assert.equal(liveKitRoomStatusLabel(base), "Not connected");
  assert.equal(liveKitRoomStatusLabel({ ...base, ready: false }), "LiveKit configuration not ready");
  assert.equal(liveKitRoomStatusLabel({ ...base, accessToken: "" }), "Sign-in required");
  assert.equal(liveKitRoomStatusLabel({ ...base, connecting: true }), "Requesting join token");
  assert.equal(liveKitRoomStatusLabel({ ...base, connecting: true, tokenIssued: true }), "Join token issued · room connecting");
  assert.equal(liveKitRoomStatusLabel({ ...base, connected: true }), "Connected");
  assert.equal(liveKitRoomStatusLabel({ ...base, error: "network" }), "Connection failed · retry available");
  assert.equal(liveKitRoomStatusLabel({ ...base, connected: true, reconnecting: true }), "Reconnecting");
  assert.equal(liveKitRoomStatusLabel({ ...base, tokenIssued: true }), "Not connected", "a token by itself must never claim room connectivity");
});

test("requests authenticated LiveKit readiness and returns only sanitized setup names", async () => {
  let request;
  const signal = new AbortController().signal;
  const readiness = await requestLiveKitReadiness({
    apiBase: "https://api.example.test",
    accessToken: userAccessToken(),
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
  assert.equal(request.init.headers.Authorization, `Bearer ${userAccessToken()}`);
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

test("readiness timeout covers a response whose body never finishes", async () => {
  let fireTimeout;
  let bodyStarted = false;
  let cleared = false;
  const check = requestLiveKitReadiness({
    apiBase: "",
    accessToken: "jwt",
    timeoutMs: 20,
    setTimer: (callback) => { fireTimeout = callback; return 8; },
    clearTimer: (id) => { assert.equal(id, 8); cleared = true; },
    fetchImpl: async () => ({
      status: 200,
      json: () => { bodyStarted = true; return new Promise(() => {}); },
    }),
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(bodyStarted, true);
  fireTimeout();
  await assert.rejects(check, /status check timed out/);
  assert.equal(cleared, true);
});

test("caller cancellation settles readiness even when the response body stalls", async () => {
  const caller = new AbortController();
  let requestSignal;
  const check = requestLiveKitReadiness({
    apiBase: "",
    accessToken: "jwt",
    signal: caller.signal,
    setTimer: () => 9,
    clearTimer() {},
    fetchImpl: async (_url, init) => {
      requestSignal = init.signal;
      return { status: 200, json: () => new Promise(() => {}) };
    },
  });
  await Promise.resolve();
  await Promise.resolve();
  caller.abort();
  await assert.rejects(check, (error) => error.name === "AbortError");
  assert.equal(requestSignal.aborted, true);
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

test("turns malformed readiness JSON into a stable retry message", async () => {
  await assert.rejects(requestLiveKitReadiness({
    apiBase: "",
    accessToken: "jwt",
    fetchImpl: async () => ({ status: 200, json: async () => { throw new SyntaxError("raw parser detail"); } }),
  }), /invalid response\. Retry the configuration check/);
  await assert.rejects(requestLiveKitReadiness({
    apiBase: "",
    accessToken: "jwt",
    fetchImpl: async () => ({ status: 200, json: async () => ["unexpected"] }),
  }), /invalid response\. Retry the configuration check/);
});

test("requests a session-scoped token with the signed-in bearer and no client room name", async () => {
  let request;
  const result = await requestLiveKitJoinToken({
    apiBase: "https://api.example.test",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async (url, init) => {
      request = { url, init };
      return { ok: true, json: async () => joinPayload() };
    },
  });
  assert.equal(request.url, `https://api.example.test/api/voice/sessions/${SESSION_ID}/token`);
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.Authorization, `Bearer ${userAccessToken()}`);
  assert.equal("body" in request.init, false);
  assert.equal(result.roomName, ROOM_NAME);
});

test("shows explicit setup guidance when the server has no LiveKit credentials", async () => {
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: false, status: 503 }),
  }), /Retry the status check/);
});

test("token 503 errors show only whitelisted backend setting names and never echo values", async () => {
  const secret = "do-not-forward-this-secret";
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({
      detail: `Correct LIVEKIT_API_KEY; hidden value: ${secret}`,
      missingConfiguration: ["LIVEKIT_API_SECRET", "ATTACKER_CONTROLLED_NAME"],
      invalidConfiguration: ["LIVEKIT_URL"],
      apiSecret: secret,
    }) }),
  }), (error) => {
    assert.match(error.message, /LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET/);
    assert.doesNotMatch(error.message, /ATTACKER_CONTROLLED_NAME|do-not-forward-this-secret/);
    return true;
  });
});

test("malformed token 503 errors fall back to a safe status-check instruction", async () => {
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => { throw new Error("raw secret detail"); } }),
  }), (error) => {
    assert.match(error.message, /Retry the status check/);
    assert.doesNotMatch(error.message, /raw secret detail/);
    return true;
  });
});

test("denies a token request for a role that is not permitted to join", async () => {
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: false, status: 403 }),
  }), /not allowed to join/);
});

test("rejects unauthenticated and foreign sessions with recoverable messages", async () => {
  await assert.rejects(requestLiveKitJoinToken({ apiBase: "", accessToken: "", sessionId: "session", fetchImpl: async () => { throw new Error("must not fetch"); } }), /Sign in/);
  await assert.rejects(requestLiveKitJoinToken({ apiBase: "", accessToken: userAccessToken(), sessionId: "5c3e77d4-94f6-4d49-8cf3-7cfc0f9b5963", fetchImpl: async () => ({ ok: false, status: 404 }) }), /not found for your account/);
});

test("forwards an abort signal and validates the short-lived SDK credentials before use", async () => {
  const controller = new AbortController();
  let request;
  await requestLiveKitJoinToken({
    apiBase: "https://api.example.test",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    signal: controller.signal,
    fetchImpl: async (_url, init) => {
      request = init;
      return { ok: true, json: async () => joinPayload() };
    },
  });
  assert.ok(request.signal instanceof AbortSignal);
  assert.notEqual(request.signal, controller.signal);
});

test("join-token request has a bounded timeout and clears the timer", async () => {
  let fireTimeout;
  let cleared = false;
  const joining = requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    timeoutMs: 10,
    setTimer: (callback) => { fireTimeout = callback; return 8; },
    clearTimer: (id) => { assert.equal(id, 8); cleared = true; },
    fetchImpl: (_url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true })),
  });
  fireTimeout();
  await assert.rejects(joining, /token request timed out/);
  assert.equal(cleared, true);
});

test("join-token timeout forwards caller cancellation to the in-flight request", async () => {
  const caller = new AbortController();
  let requestSignal;
  const joining = requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    signal: caller.signal,
    setTimer: () => 1,
    clearTimer() {},
    fetchImpl: (_url, init) => {
      requestSignal = init.signal;
      return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
    },
  });
  caller.abort();
  await assert.rejects(joining, /aborted/);
  assert.equal(requestSignal.aborted, true);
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
      accessToken: userAccessToken(),
      sessionId: SESSION_ID,
      fetchImpl: async () => ({ ok: true, json: async () => payload }),
    }), /invalid join response/);
  }
});

test("turns malformed join-token JSON into the standard invalid-response error", async () => {
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError("raw parser detail"); } }),
  }), /invalid join response/);
});

test("allows plain WebSocket only for local development servers", async () => {
  const response = await requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: true, json: async () => joinPayload({ serverUrl: "ws://localhost:7880" }) }),
  });
  assert.equal(response.serverUrl, "ws://localhost:7880/");
});

test("forwards only browser-required fields and never exposes server API credentials", async () => {
  const response = await requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: true, json: async () => ({
      ...joinPayload(),
      apiKey: "must-not-reach-client",
      apiSecret: "must-not-reach-client",
      debug: "must-not-reach-client",
    }) }),
  });
  assert.deepEqual(Object.keys(response).sort(), ["expiresInSeconds", "participantToken", "roomName", "serverUrl"]);
  assert.equal("apiKey" in response, false);
  assert.equal("apiSecret" in response, false);
});

test("rejects malformed, expired, or overlong JWTs and room or participant claim mismatches", async () => {
  const nowSeconds = 1_800_000_000;
  const expired = participantToken({ claims: { exp: nowSeconds - 61 }, nowSeconds });
  const overlong = participantToken({ claims: { exp: nowSeconds + 661 }, nowSeconds });
  const wrongRoom = participantToken({ claims: { video: { roomJoin: true, room: "another-room" } }, nowSeconds });
  const wrongIdentity = participantToken({ claims: { sub: "candidate-someone-else" }, nowSeconds });
  const anotherAccountIdentity = participantToken({ claims: { sub: "candidate-5c3e77d4-94f6-4d49-8cf3-7cfc0f9b5963" }, nowSeconds });
  const noJoinGrant = participantToken({ claims: { video: { roomJoin: false, room: ROOM_NAME } }, nowSeconds });
  const wrongAlgorithm = participantToken({ header: { alg: "none" }, nowSeconds });
  const noSignature = `${participantToken({ nowSeconds }).split(".").slice(0, 2).join(".")}.`;

  for (const token of ["opaque-token", expired, overlong, wrongRoom, wrongIdentity, anotherAccountIdentity, noJoinGrant, wrongAlgorithm, noSignature]) {
    await assert.rejects(requestLiveKitJoinToken({
      apiBase: "",
      accessToken: userAccessToken(),
      sessionId: SESSION_ID,
      nowSeconds,
      fetchImpl: async () => ({ ok: true, json: async () => joinPayload({ participantToken: token }, { nowSeconds }) }),
    }), (error) => {
      assert.equal(error.message, "The voice service returned an invalid join response.");
      assert.doesNotMatch(error.message, /opaque-token|candidate-someone-else|5c3e77d4/);
      return true;
    });
  }

  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: SESSION_ID,
    fetchImpl: async () => ({ ok: true, json: async () => joinPayload({ roomName: "different-room" }) }),
  }), /invalid join response/);
});

test("rejects invalid session identifiers before sending an authenticated request", async () => {
  let called = false;
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: userAccessToken(),
    sessionId: "not-a-session-id",
    fetchImpl: async () => { called = true; throw new Error("should not be called"); },
  }), /session identifier is invalid.*start a new interview/i);
  assert.equal(called, false);
});

test("rejects an access token without a UUID subject before requesting room credentials", async () => {
  let called = false;
  await assert.rejects(requestLiveKitJoinToken({
    apiBase: "",
    accessToken: "opaque-auth-token",
    sessionId: SESSION_ID,
    fetchImpl: async () => { called = true; throw new Error("should not be called"); },
  }), /sign-in token is invalid.*sign in again/i);
  assert.equal(called, false);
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

test("connection deadline disconnects immediately and again if the room connects late", async () => {
  let fireTimeout;
  let resolveConnect;
  let disconnects = 0;
  const room = {
    connect: () => new Promise((resolve) => { resolveConnect = resolve; }),
    disconnect: async () => { disconnects += 1; },
  };
  const connecting = connectLiveKitRoomWithDeadline(room, "wss://voice.example.test", "short-lived-token", {
    timeoutMs: 25,
    setTimer: (callback) => { fireTimeout = callback; return 3; },
    clearTimer: (id) => assert.equal(id, 3),
  });
  await Promise.resolve();
  assert.equal(typeof resolveConnect, "function");
  fireTimeout();
  await assert.rejects(connecting, (error) => error.name === "TimeoutError");
  assert.equal(disconnects, 1);

  resolveConnect();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(disconnects, 2, "a late SDK connect is disconnected after the timeout cleanup");
});

test("connection cancellation disconnects a late SDK success", async () => {
  const caller = new AbortController();
  let resolveConnect;
  let disconnects = 0;
  const room = {
    connect: () => new Promise((resolve) => { resolveConnect = resolve; }),
    disconnect: async () => { disconnects += 1; },
  };
  const connecting = connectLiveKitRoomWithDeadline(room, "wss://voice.example.test", "short-lived-token", {
    signal: caller.signal,
    setTimer: () => 4,
    clearTimer() {},
  });
  await Promise.resolve();
  caller.abort();
  await assert.rejects(connecting, (error) => error.name === "AbortError");
  assert.equal(disconnects, 1);

  resolveConnect();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(disconnects, 2);
});

test("a rejected SDK connection cleans up a partially opened room transport", async () => {
  const failure = new Error("transport failed after setup");
  let disconnects = 0;
  const room = {
    connect: async () => { throw failure; },
    disconnect: async () => { disconnects += 1; },
  };

  await assert.rejects(
    connectLiveKitRoomWithDeadline(room, "wss://voice.example.test", "short-lived-token"),
    (error) => error === failure,
  );
  assert.equal(disconnects, 1, "failed room joins must release any partially opened SDK resources");
});

test("successful room connection clears its deadline without disconnecting", async () => {
  let cleared = false;
  let connects = 0;
  let disconnects = 0;
  await connectLiveKitRoomWithDeadline({
    connect: async (url, token) => {
      connects += 1;
      assert.equal(url, "wss://voice.example.test");
      assert.equal(token, "short-lived-token");
    },
    disconnect: async () => { disconnects += 1; },
  }, "wss://voice.example.test", "short-lived-token", {
    setTimer: () => 5,
    clearTimer: (id) => { assert.equal(id, 5); cleared = true; },
  });
  assert.equal(connects, 1);
  assert.equal(disconnects, 0);
  assert.equal(cleared, true);
});

test("safe room teardown absorbs SDK disconnect errors", async () => {
  await assert.doesNotReject(disconnectLiveKitRoomSafely({ disconnect: async () => { throw new Error("already disconnected"); } }));
  await assert.doesNotReject(disconnectLiveKitRoomSafely(null));
});
