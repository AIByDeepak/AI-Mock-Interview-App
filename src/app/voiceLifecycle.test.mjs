import test from "node:test";
import assert from "node:assert/strict";
import { cancelSpeechOutput, createRecognitionRestartController, isExpectedSpeechCancellation, isTerminalSpeechError, releaseSpeechRecognition, startSpeechRecognitionAfterBargeIn } from "./voiceLifecycle.mjs";

test("permission and missing-device failures end a voice capture attempt", () => {
  for (const error of ["not-allowed", "service-not-allowed", "audio-capture"]) assert.equal(isTerminalSpeechError(error), true);
});

test("recoverable speech errors remain retryable", () => {
  for (const error of ["no-speech", "network", "aborted", "unknown"]) assert.equal(isTerminalSpeechError(error), false);
});

test("barge-in cancels current speech synthesis", () => {
  let cancellations = 0;
  assert.equal(cancelSpeechOutput({ cancel: () => cancellations++ }), true);
  assert.equal(cancellations, 1);
  assert.equal(cancelSpeechOutput(null), false);
});

test("speech output is cancelled before recognition starts so the microphone cannot hear TTS", () => {
  const events = [];
  const started = startSpeechRecognitionAfterBargeIn({ start: () => events.push("recognition-start") }, { cancel: () => events.push("speech-cancel") });
  assert.equal(started, true);
  assert.deepEqual(events, ["speech-cancel", "recognition-start"]);
  assert.equal(startSpeechRecognitionAfterBargeIn(null, { cancel() {} }), false);
});

test("natural recognition end can restart hands-free capture, while manual stop cancels restart", () => {
  let nextId = 0;
  const timers = new Map();
  const restarted = [];
  const controller = createRecognitionRestartController(
    (callback, delay) => { const id = ++nextId; timers.set(id, { callback, delay }); return id; },
    (id) => timers.delete(id),
  );
  let handsFree = true;
  controller.schedule(() => handsFree, () => restarted.push("resumed"));
  const scheduled = [...timers.values()][0];
  assert.equal(scheduled.delay, 150);
  timers.clear();
  scheduled.callback();
  assert.deepEqual(restarted, ["resumed"]);

  controller.schedule(() => handsFree, () => restarted.push("stale"));
  handsFree = false;
  controller.cancel();
  assert.equal(timers.size, 0);
  assert.deepEqual(restarted, ["resumed"]);
});

test("recognition cleanup clears callbacks and aborts an errored capture", () => {
  const events = [];
  const recognition = { onresult() {}, onerror() {}, onend() {}, stop: () => events.push("stop"), abort: () => events.push("abort") };
  assert.equal(releaseSpeechRecognition(recognition, "abort"), true);
  assert.deepEqual([recognition.onresult, recognition.onerror, recognition.onend], [null, null, null]);
  assert.deepEqual(events, ["abort"]);
  assert.equal(releaseSpeechRecognition(null), false);
});

test("intentional speech cancellation is distinct from playback failure", () => {
  assert.equal(isExpectedSpeechCancellation("canceled"), true);
  assert.equal(isExpectedSpeechCancellation("interrupted"), true);
  assert.equal(isExpectedSpeechCancellation("audio-busy"), false);
});
