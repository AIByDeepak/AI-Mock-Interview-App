import test from "node:test";
import assert from "node:assert/strict";
import { resumeAudioContextWhileCurrent } from "./deviceSetupLifecycle.mjs";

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
