import test from "node:test";
import assert from "node:assert/strict";
import { isTerminalSpeechError } from "./voiceLifecycle.mjs";

test("permission and missing-device failures end a voice capture attempt", () => {
  for (const error of ["not-allowed", "service-not-allowed", "audio-capture"]) assert.equal(isTerminalSpeechError(error), true);
});

test("recoverable speech errors remain retryable", () => {
  for (const error of ["no-speech", "network", "aborted", "unknown"]) assert.equal(isTerminalSpeechError(error), false);
});
