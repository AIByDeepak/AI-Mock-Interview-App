import test from "node:test";
import assert from "node:assert/strict";
import { createDeviceRequestGeneration, isKnownDeviceMissing, isUsableCameraStream, resumeAudioContextWhileCurrent } from "./deviceSetupLifecycle.mjs";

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
