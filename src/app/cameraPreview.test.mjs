import test from "node:test";
import assert from "node:assert/strict";
import { attachCameraPreview } from "./cameraPreview.mjs";

function fakeEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name) { listeners.delete(name); },
    emit(name) { listeners.get(name)?.(); },
    listeners,
  };
}

test("attaches muted inline preview, plays it, and clears stream on cleanup", async () => {
  const events = fakeEventTarget();
  const track = { readyState: "live", ...fakeEventTarget() };
  const stream = { getVideoTracks: () => [track] };
  let plays = 0;
  let pauses = 0;
  const video = {
    ...events,
    muted: false,
    autoplay: false,
    playsInline: false,
    readyState: 2,
    videoWidth: 640,
    videoHeight: 360,
    srcObject: null,
    play() { plays += 1; return Promise.resolve(); },
    pause() { pauses += 1; },
  };
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  assert.equal(video.srcObject, stream);
  assert.equal(video.muted, true);
  assert.equal(video.autoplay, true);
  assert.equal(video.playsInline, true);
  assert.equal(plays, 1);
  video.emit("playing");
  assert.equal(messages.at(-1), "");
  cleanup();
  assert.equal(video.srcObject, null);
  assert.equal(pauses, 1);
});

test("reports inactive and muted tracks, missing frames, and rejected autoplay", async () => {
  const events = fakeEventTarget();
  const trackEvents = fakeEventTarget();
  const track = { readyState: "live", ...trackEvents };
  const stream = { getVideoTracks: () => [track] };
  const video = {
    ...events,
    muted: false,
    autoplay: false,
    playsInline: false,
    readyState: 1,
    videoWidth: 0,
    videoHeight: 0,
    srcObject: null,
    play: () => Promise.reject(new DOMException("blocked", "NotAllowedError")),
    pause() {},
  };
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  video.emit("loadedmetadata");
  track.emit("mute");
  await Promise.resolve();
  assert(messages.some((message) => message.includes("waiting for video frames")));
  assert(messages.some((message) => message.includes("track is muted")));
  assert(messages.some((message) => message.includes("playback was blocked")));
  cleanup();

  const inactiveMessages = [];
  attachCameraPreview(video, { getVideoTracks: () => [{ readyState: "ended" }] }, (message) => inactiveMessages.push(message));
  assert(inactiveMessages.some((message) => message.includes("track is not active")));
});

test("reports an already-muted camera track and clears the warning when frames recover", () => {
  const events = fakeEventTarget();
  const trackEvents = fakeEventTarget();
  const track = { readyState: "live", muted: true, ...trackEvents };
  const stream = { getVideoTracks: () => [track] };
  const video = {
    ...events, muted: false, autoplay: false, playsInline: false,
    readyState: 2, videoWidth: 640, videoHeight: 360, srcObject: null,
    play: () => Promise.resolve(), pause() {},
  };
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  assert.match(messages.at(-1), /track is muted/);
  track.muted = false;
  track.emit("unmute");
  assert.equal(messages.at(-1), "");
  cleanup();
});

test("ignores an autoplay rejection that arrives after preview teardown", async () => {
  const events = fakeEventTarget();
  let rejectPlayback;
  const video = {
    ...events, muted: false, autoplay: false, playsInline: false,
    readyState: 0, videoWidth: 0, videoHeight: 0, srcObject: null,
    play: () => new Promise((_, reject) => { rejectPlayback = reject; }), pause() {},
  };
  const stream = { getVideoTracks: () => [{ readyState: "live", ...fakeEventTarget() }] };
  const messages = [];
  const cleanup = attachCameraPreview(video, stream, (message) => messages.push(message));
  cleanup();
  rejectPlayback(new DOMException("blocked", "NotAllowedError"));
  await Promise.resolve();
  assert.equal(messages.some((message) => message.includes("playback was blocked")), false);
});
