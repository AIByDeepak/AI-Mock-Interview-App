import test from "node:test";
import assert from "node:assert/strict";
import { isMicrophonePermissionDenied, isSpeechRecognitionPermissionDenied } from "./microphonePermission.mjs";

test("classifies browser getUserMedia permission and secure-context failures", () => {
  assert.equal(isMicrophonePermissionDenied({ name: "NotAllowedError" }), true);
  assert.equal(isMicrophonePermissionDenied({ name: "SecurityError" }), true);
  assert.equal(isMicrophonePermissionDenied({ name: "NotFoundError" }), false);
  assert.equal(isMicrophonePermissionDenied(null), false);
});

test("classifies Web Speech permission errors independently", () => {
  assert.equal(isSpeechRecognitionPermissionDenied("not-allowed"), true);
  assert.equal(isSpeechRecognitionPermissionDenied("service-not-allowed"), true);
  assert.equal(isSpeechRecognitionPermissionDenied("audio-capture"), false);
});
