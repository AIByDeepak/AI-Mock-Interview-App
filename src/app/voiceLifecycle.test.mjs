import test from "node:test";
import assert from "node:assert/strict";
import { cancelSpeechOutput, isExpectedSpeechCancellation, isTerminalSpeechError, releaseSpeechRecognition } from "./voiceLifecycle.mjs";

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
