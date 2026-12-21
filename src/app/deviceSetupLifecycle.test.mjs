import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { acquireMediaStream, audioResumeFailureNotice, createDeviceRequestGeneration, displayShareFailureMessage, isKnownDeviceMissing, isOwnedMicrophoneResource, isUsableCameraStream, isUsableDisplayShareStream, keepCurrentDisplayShareOrStop, microphoneCaptureConstraints, refreshDeviceInventoryInBackground, resumeAudioContextWhileCurrent, stopDisplayShareStream } from "./deviceSetupLifecycle.mjs";

const deviceSetupSource = readFileSync(new URL("./InterviewDeviceSetup.tsx", import.meta.url), "utf8");
const voiceControlsSource = readFileSync(new URL("./InterviewVoiceControls.tsx", import.meta.url), "utf8");

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => { resolve = resolvePromise; reject = rejectPromise; });
  return { promise, resolve, reject };
}

function fakeStream() {
  const stopped = [];
  return {
    stopped,
    getTracks: () => [{ stop: () => stopped.push(true) }, { stop: () => stopped.push(true) }],
  };
}

test("media permission timeout rejects promptly and stops a stream that arrives later", async () => {
  let fireTimeout;
  let cleared = false;
  const pending = deferred();
  const stream = fakeStream();
  const request = acquireMediaStream(() => pending.promise, {}, {
    timeoutMs: 10,
    setTimer: (callback) => { fireTimeout = callback; return 9; },
    clearTimer: (id) => { assert.equal(id, 9); cleared = true; },
  });

  fireTimeout();
  await assert.rejects(request, (error) => error.name === "TimeoutError");
  pending.resolve(stream);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(stream.stopped, [true, true]);
  assert.equal(cleared, true);
});

test("canceling media permission stops a late stream and reports abort", async () => {
  const controller = new AbortController();
  const pending = deferred();
  const stream = fakeStream();
  const request = acquireMediaStream(() => pending.promise, {}, { signal: controller.signal });

  controller.abort();
  await assert.rejects(request, (error) => error.name === "AbortError");
  pending.resolve(stream);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(stream.stopped, [true, true]);
});

test("successful media acquisition clears its deadline without stopping the owned stream", async () => {
  let cleared = false;
  const stream = fakeStream();
  const acquired = await acquireMediaStream(async () => stream, {}, {
    setTimer: () => 4,
    clearTimer: (id) => { assert.equal(id, 4); cleared = true; },
  });

  assert.equal(acquired, stream);
  assert.equal(cleared, true);
  assert.deepEqual(stream.stopped, []);
});

test("microphone capture requests supported echo and noise processing with a basic-browser fallback", () => {
  assert.deepEqual(microphoneCaptureConstraints({
    getSupportedConstraints: () => ({ echoCancellation: true, noiseSuppression: true, autoGainControl: false }),
  }, "mic-1"), {
    audio: { deviceId: { exact: "mic-1" }, echoCancellation: { ideal: true }, noiseSuppression: { ideal: true } },
    video: false,
  });
  assert.deepEqual(microphoneCaptureConstraints({ getSupportedConstraints: () => ({}) }), { audio: true, video: false });
  assert.deepEqual(microphoneCaptureConstraints({ getSupportedConstraints: () => { throw new Error("unsupported"); } }, "mic-2"), {
    audio: { deviceId: { exact: "mic-2" } }, video: false,
  });
  assert.match(deviceSetupSource, /microphoneCaptureConstraints\(navigator\.mediaDevices, micId\)/);
  assert.match(deviceSetupSource, /microphoneCaptureConstraints\(navigator\.mediaDevices, deviceId\)/);
  assert.match(voiceControlsSource, /microphoneCaptureConstraints\(navigator\.mediaDevices\)/);
});

test("device inventory refresh cannot keep an acquired camera or microphone in its busy state", async () => {
  let finishEnumeration;
  let inventoryFinished = false;
  const refreshResult = refreshDeviceInventoryInBackground(() => new Promise((resolve) => {
    finishEnumeration = () => { inventoryFinished = true; resolve(); };
  }));

  assert.equal(refreshResult, undefined, "the permission/start request does not await optional enumeration");
  assert.equal(inventoryFinished, false, "enumeration may still be pending after setup has been released");
  assert.match(deviceSetupSource, /setCameraOn\(true\);\s*setDeviceNotice\(""\);\s*refreshDeviceInventoryInBackground\(refreshDevices\);/);
  assert.match(deviceSetupSource, /setMicOn\(true\);\s*refreshDeviceInventoryInBackground\(refreshDevices\);/);

  finishEnumeration();
  await Promise.resolve();
  assert.equal(inventoryFinished, true);
});

test("device inventory failure does not reject or undo a successfully acquired media stream", async () => {
  assert.doesNotThrow(() => refreshDeviceInventoryInBackground(() => Promise.reject(new Error("enumeration unavailable"))));
  await new Promise((resolve) => setImmediate(resolve));
});

test("device enumeration detects removal only for a known active device", () => {
  const devices = [{ deviceId: "camera-a" }, { deviceId: "camera-b" }];
  assert.equal(isKnownDeviceMissing("camera-a", devices), false);
  assert.equal(isKnownDeviceMissing("camera-gone", devices), true);
  assert.equal(isKnownDeviceMissing("", devices), false);
  assert.equal(isKnownDeviceMissing("camera-a", null), false);
});

test("camera setup rejects streams without an active, enabled video track", () => {
  const liveTrack = { readyState: "live", enabled: true };
  assert.equal(isUsableCameraStream({ active: true, getVideoTracks: () => [liveTrack] }), true);
  assert.equal(isUsableCameraStream({ active: false, getVideoTracks: () => [liveTrack] }), false);
  assert.equal(isUsableCameraStream({ active: true, getVideoTracks: () => [{ readyState: "ended", enabled: true }] }), false);
  assert.equal(isUsableCameraStream({ active: true, getVideoTracks: () => [{ readyState: "live", enabled: false }] }), false);
  assert.equal(isUsableCameraStream({ active: true, getVideoTracks: () => [] }), false);
  assert.equal(isUsableCameraStream(null), false);
});

test("display sharing requires a live enabled display video track", () => {
  assert.equal(isUsableDisplayShareStream({ active: true, getVideoTracks: () => [{ readyState: "live", enabled: true }] }), true);
  assert.equal(isUsableDisplayShareStream({ active: false, getVideoTracks: () => [{ readyState: "live", enabled: true }] }), false);
  assert.equal(isUsableDisplayShareStream({ active: true, getVideoTracks: () => [{ readyState: "ended", enabled: true }] }), false);
  assert.equal(isUsableDisplayShareStream({ active: true, getVideoTracks: () => [{ readyState: "live", enabled: false }] }), false);
  assert.equal(isUsableDisplayShareStream({ active: true, getVideoTracks: () => [] }), false);
});

test("late display capture after cancel, session change, or unmount stops every display track only", () => {
  const cameraStopped = [];
  const displayStopped = [];
  const camera = { getTracks: () => [{ stop: () => cameraStopped.push(true) }] };
  for (const lifecycleChange of ["cancel", "session-change", "unmount"]) {
    const requests = createDeviceRequestGeneration();
    const request = requests.begin();
    requests.invalidate();
    const display = {
      getTracks: () => [
        { stop: () => displayStopped.push(`${lifecycleChange}:video`) },
        { stop: () => displayStopped.push(`${lifecycleChange}:audio`) },
      ],
    };
    assert.equal(keepCurrentDisplayShareOrStop(display, () => requests.isCurrent(request)), false);
  }
  assert.deepEqual(displayStopped, ["cancel:video", "cancel:audio", "session-change:video", "session-change:audio", "unmount:video", "unmount:audio"]);
  assert.deepEqual(cameraStopped, [], "display cleanup must not stop a separately owned camera stream");
  stopDisplayShareStream(camera);
  assert.deepEqual(cameraStopped, [true], "the stop helper affects only the stream it is given");
});

test("screen picker denial, cancellation, and ended-device failures have actionable messages", () => {
  assert.match(displayShareFailureMessage({ name: "NotAllowedError" }), /denied or canceled.*browser picker.*retry/i);
  assert.match(displayShareFailureMessage({ name: "AbortError" }), /canceled.*try again/i);
  assert.match(displayShareFailureMessage({ name: "NotFoundError" }), /No shareable screen or window/);
  assert.match(displayShareFailureMessage({ name: "NotReadableError" }), /screen is unavailable/);
});

test("microphone switch invalidates the old request before starting a fresh generation", () => {
  const requests = createDeviceRequestGeneration();
  const previous = requests.begin();
  requests.invalidate(); // stop the current stream/request first
  const replacement = requests.begin();
  assert.notEqual(previous, replacement);
  assert.equal(requests.isCurrent(previous), false);
  assert.equal(requests.finish(previous), false);
  assert.equal(requests.isCurrent(replacement), true);
  assert.equal(requests.finish(replacement), true);
  assert.equal(requests.isCurrent(replacement), false);
});

test("microphone meter ownership survives request completion but ends with stream replacement or unmount", async () => {
  const requests = createDeviceRequestGeneration();
  const generation = requests.begin();
  const stream = fakeStream();
  const context = {};
  const acquired = await acquireMediaStream(async (constraints) => {
    assert.deepEqual(constraints, { audio: true, video: false });
    return stream;
  }, { audio: true, video: false });
  let currentStream = acquired;
  let currentContext = context;
  const isOwned = (isMounted = true) => isOwnedMicrophoneResource({
    isMounted,
    stream: acquired,
    currentStream,
    context,
    currentContext,
  });

  assert.equal(requests.isCurrent(generation), true);
  assert.equal(isOwned(), true);
  requests.finish(generation);
  assert.equal(requests.isCurrent(generation), false);
  assert.equal(isOwned(), true, "the meter must continue after the permission request is finished");
  assert.match(deviceSetupSource, /isOwnedMicrophoneResource\(\{ isMounted: mounted\.current, stream, currentStream: micStream\.current, context, currentContext: audioContext\.current \}\)/);

  currentStream = fakeStream();
  assert.equal(isOwned(), false);
  currentStream = acquired;
  currentContext = {};
  assert.equal(isOwned(), false);
  assert.equal(isOwned(false), false);
});

test("disposes a microphone stream if the device panel unmounts while AudioContext is resuming", async () => {
  let finishResume;
  let current = true;
  let stopped = 0;
  let closed = 0;
  const stream = {
    getAudioTracks: () => [{ readyState: "live", stop: () => stopped++ }],
    getTracks: () => [{ stop: () => stopped++ }],
  };
  const context = { resume: () => new Promise((resolve) => { finishResume = resolve; }), close: () => { closed++; return Promise.resolve(); } };
  const pending = resumeAudioContextWhileCurrent(context, stream, () => current);
  current = false;
  finishResume();
  assert.equal(await pending, false);
  assert.equal(stopped, 1);
  assert.equal(closed, 1);
});

test("does not tear down an active microphone after AudioContext resumes", async () => {
  let stopped = 0;
  let closed = 0;
  const stream = {
    getAudioTracks: () => [{ readyState: "live" }],
    getTracks: () => [{ stop: () => stopped++ }],
  };
  const context = { resume: async () => {}, close: async () => { closed++; } };
  assert.equal(await resumeAudioContextWhileCurrent(context, stream, () => true), true);
  assert.equal(stopped, 0);
  assert.equal(closed, 0);
});

test("stops a microphone that ends while its audio context resumes", async () => {
  let stopped = 0;
  let closed = 0;
  const stream = {
    getAudioTracks: () => [{ readyState: "ended" }],
    getTracks: () => [{ stop: () => stopped++ }],
  };
  const context = { resume: async () => {}, close: async () => { closed++; } };
  assert.equal(await resumeAudioContextWhileCurrent(context, stream, () => true), false);
  assert.equal(stopped, 1);
  assert.equal(closed, 1);
});

test("shows a retryable message when a microphone ends during setup but suppresses stale notices", () => {
  assert.match(audioResumeFailureNotice(true, true), /microphone stopped before setup finished.*select another microphone.*retry/i);
  assert.equal(audioResumeFailureNotice(false, false), "");
  assert.equal(audioResumeFailureNotice(true, false), "");
});
