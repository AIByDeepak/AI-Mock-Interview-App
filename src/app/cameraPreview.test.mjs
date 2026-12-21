import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attachCameraPreview, createMediaDeviceEnumerationGuard } from "./cameraPreview.mjs";

const deviceSetupSource = readFileSync(new URL("./InterviewDeviceSetup.tsx", import.meta.url), "utf8");

function fakeEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name) { listeners.delete(name); },
    emit(name) { listeners.get(name)?.(); },
    listeners,
  };
}

function fakeClock() {
  let next = 1;
  const timers = new Map();
  return {
    setTimer(fn) { const id = next++; timers.set(id, fn); return id; },
    clearTimer(id) { timers.delete(id); },
    fireAll() { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } },
    get size() { return timers.size; },
  };
}

function fixture({ readyState = 2, width = 640, height = 360, track = {}, frameApi = false } = {}) {
  const videoEvents = fakeEventTarget();
  const trackEvents = fakeEventTarget();
  const streamEvents = fakeEventTarget();
  const cameraTrack = { readyState: "live", enabled: true, muted: false, ...track, ...trackEvents };
  const stream = { active: true, getVideoTracks: () => [cameraTrack], ...streamEvents };
  let frameCallback;
  const video = {
    ...videoEvents, muted: false, autoplay: false, playsInline: false,
    readyState, videoWidth: width, videoHeight: height, srcObject: null,
    play: () => Promise.resolve(), pause() {},
    ...(frameApi ? {
      requestVideoFrameCallback(callback) { frameCallback = callback; return 7; },
      cancelVideoFrameCallback() { frameCallback = null; },
    } : {}),
    produceFrame() { frameCallback?.(); },
  };
  return { video, stream, track: cameraTrack };
}

test("device enumeration guard rejects stale overlapping scans and invalidates on teardown", () => {
  const guard = createMediaDeviceEnumerationGuard();
  const first = guard.begin();
  const second = guard.begin();
  assert.equal(guard.isCurrent(first), false);
  assert.equal(guard.isCurrent(second), true);
  guard.invalidate();
  assert.equal(guard.isCurrent(second), false);
  const afterTeardown = guard.begin();
  assert.equal(guard.isCurrent(afterTeardown), true);
});

test("reveals the candidate video as soon as the live camera stream is acquired", () => {
  assert.match(deviceSetupSource, /onCameraStateChange\(cameraOn\)/);
  assert.doesNotMatch(deviceSetupSource, /onCameraStateChange\(cameraOn\s*&&\s*cameraPreviewReady\)/);
  assert.match(deviceSetupSource, /aria-pressed=\{cameraOn\s*&&\s*cameraPreviewReady\}/);
  assert.match(deviceSetupSource, /attachCameraPreview\(video, stream/);
});

test("attaches muted inline preview and clears only its own stream on cleanup", () => {
  const { video, stream } = fixture();
  let plays = 0;
  let pauses = 0;
  video.play = () => { plays += 1; return Promise.resolve(); };
  video.pause = () => { pauses += 1; };
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  assert.equal(video.srcObject, stream);
  assert.equal(video.muted, true);
  assert.equal(video.autoplay, true);
  assert.equal(video.playsInline, true);
  assert.equal(plays, 1);
  assert.equal(messages.at(-1), undefined, "previous media dimensions must not make the new stream look ready");
  video.emit("loadeddata");
  assert.equal(messages.at(-1), "");
  cleanup();
  assert.equal(video.srcObject, null);
  assert.equal(pauses, 1);
});

test("reports no track, inactive, disabled, and muted camera states", () => {
  const missing = [];
  attachCameraPreview({}, { getVideoTracks: () => [] }, (message) => missing.push(message));
  assert.match(missing[0], /No camera video track/);

  const { video, stream, track } = fixture({ track: { enabled: false } });
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  assert.match(messages.at(-1), /track is disabled/);
  track.enabled = true;
  track.muted = true;
  track.emit("mute");
  assert.match(messages.at(-1), /temporarily muted/);
  track.readyState = "ended";
  track.emit("ended");
  assert.match(messages.at(-1), /Camera stopped/);
  cleanup();
});

test("stream inactive event clears preview readiness even without a track ended event", () => {
  const { video, stream } = fixture({ frameApi: true, readyState: 2 });
  const messages = [];
  const readiness = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message), { onReady: (ready) => readiness.push(ready) });

  stream.active = false;
  stream.emit("inactive");

  assert.match(messages.at(-1), /stream became inactive/i);
  assert.deepEqual(readiness, [false]);
  cleanup();
  assert.equal(stream.listeners.size, 0);
});

test("uses deterministic watchdog for connected streams that never produce frames", () => {
  const clock = fakeClock();
  const { video, stream } = fixture({ readyState: 1, width: 0, height: 0 });
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message), {
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    frameTimeoutMs: 5,
  });
  assert.equal(clock.size, 1);
  clock.fireAll();
  assert.match(messages.at(-1), /no preview frame arrived/);
  cleanup();
  assert.equal(clock.size, 0);
});

test("does not mistake stale dimensions for a frame from the newly attached stream", () => {
  const clock = fakeClock();
  const { video, stream } = fixture({ readyState: 2, width: 640, height: 360 });
  const messages = [];
  const readiness = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message), {
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    frameTimeoutMs: 5,
    onReady: (ready) => readiness.push(ready),
  });

  assert.deepEqual(readiness, [], "readiness waits for a post-attachment playback event");
  clock.fireAll();
  assert.match(messages.at(-1), /no preview frame arrived/i);
  assert.deepEqual(readiness, [false]);
  cleanup();
});

test("waits for an actual video frame when frame callbacks are available", () => {
  const { video, stream } = fixture({ frameApi: true, readyState: 2 });
  const messages = [];
  const clock = fakeClock();
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message), {
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  assert.equal(messages.at(-1), undefined);
  video.produceFrame();
  assert.equal(messages.at(-1), "");
  cleanup();
});

test("reports preview ready only after a real frame and clears readiness when muted", () => {
  const { video, stream, track } = fixture({ frameApi: true, readyState: 2 });
  const readiness = [];
  const cleanup = attachCameraPreview(video, stream, () => {}, { onReady: (ready) => readiness.push(ready) });
  assert.deepEqual(readiness, []);
  video.produceFrame();
  assert.deepEqual(readiness, [true]);
  track.muted = true;
  track.emit("mute");
  assert.deepEqual(readiness, [true, false]);
  cleanup();
});

test("publishes preview readiness once instead of clearing shared device notices on every frame", () => {
  const { video, stream } = fixture({ frameApi: true, readyState: 2 });
  const messages = [];
  const readiness = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message), {
    onReady: (ready) => readiness.push(ready),
  });

  video.produceFrame();
  video.produceFrame();
  video.produceFrame();

  assert.deepEqual(messages, [""]);
  assert.deepEqual(readiness, [true]);
  cleanup();
});

test("reports playback rejection and ignores late events after cleanup", async () => {
  const { video, stream } = fixture();
  let rejectPlayback;
  video.play = () => new Promise((_, reject) => { rejectPlayback = reject; });
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  cleanup();
  rejectPlayback(new DOMException("blocked", "NotAllowedError"));
  video.emit("error");
  await Promise.resolve();
  assert.equal(messages.some((message) => message.includes("could not start")), false);
  assert.equal(messages.some((message) => message.includes("failed")), false);
});

test("a camera play rejection remains visible while the owned stream is still attached", async () => {
  const { video, stream } = fixture();
  video.play = () => Promise.reject(new DOMException("autoplay blocked", "NotAllowedError"));
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  await Promise.resolve();
  assert.equal(video.srcObject, stream);
  assert.match(messages.at(-1), /preview could not start.*retry/i);
  cleanup();
  assert.equal(video.srcObject, null);
});

test("a failed preview can be retried and becomes ready only after a frame arrives", async () => {
  const { video, stream } = fixture({ frameApi: true, readyState: 2 });
  const messages = [];
  const readiness = [];
  video.play = () => Promise.reject(new DOMException("playback blocked", "NotAllowedError"));
  const failedCleanup = attachCameraPreview(video, stream, (message) => messages.push(message), {
    onReady: (ready) => readiness.push(ready),
  });
  await Promise.resolve();
  assert.match(messages.at(-1), /preview could not start/i);
  assert.deepEqual(readiness, [false]);
  failedCleanup();
  assert.equal(video.srcObject, null);

  video.play = () => Promise.resolve();
  const retryCleanup = attachCameraPreview(video, stream, (message) => messages.push(message), {
    onReady: (ready) => readiness.push(ready),
  });
  assert.equal(video.srcObject, stream);
  assert.deepEqual(readiness, [false], "dimensions alone do not mark a frame-callback preview ready");
  video.produceFrame();
  assert.deepEqual(readiness, [false, true]);
  assert.equal(messages.at(-1), "");
  retryCleanup();
  assert.equal(video.srcObject, null);
});

test("does not pause or clear a video stream replaced by a later owner", () => {
  const { video, stream } = fixture();
  const replacement = { marker: "replacement" };
  let pauses = 0;
  video.pause = () => { pauses += 1; };
  const cleanup = attachCameraPreview(video, stream, () => {});
  video.srcObject = replacement;
  cleanup();
  assert.equal(video.srcObject, replacement);
  assert.equal(pauses, 0, "teardown must not pause playback owned by the replacement stream");
});
