import test from "node:test";
import assert from "node:assert/strict";
import { cancelSpeechOutput, createRecognitionRestartController, createSpeechOutputController, isExpectedSpeechCancellation, isTerminalSpeechError, releaseSpeechRecognition, replyEffectAction, shouldRestartAfterSpeechError, startSpeechRecognitionAfterBargeIn } from "./voiceLifecycle.mjs";

test("permission and missing-device failures end a voice capture attempt", () => {
  for (const error of ["not-allowed", "service-not-allowed", "audio-capture"]) assert.equal(isTerminalSpeechError(error), true);
});

test("recoverable speech errors remain retryable", () => {
  for (const error of ["no-speech", "network", "aborted", "unknown"]) assert.equal(isTerminalSpeechError(error), false);
});

test("a normal no-speech pause resumes hands-free capture, while other errors require explicit retry", () => {
  assert.equal(shouldRestartAfterSpeechError("no-speech", true), true);
  assert.equal(shouldRestartAfterSpeechError("no-speech", false), false);
  assert.equal(shouldRestartAfterSpeechError("network", true), false);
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

test("reply effect defers during auto-turn TTS so it cannot cancel the awaited AI reply", () => {
  assert.equal(replyEffectAction({ listening: false, cloudRecording: false, autoReplyPending: true }), "defer");
  assert.equal(replyEffectAction({ listening: true, cloudRecording: false, autoReplyPending: true }), "cancel");
  assert.equal(replyEffectAction({ listening: false, cloudRecording: true, autoReplyPending: false }), "cancel");
  assert.equal(replyEffectAction({ listening: false, cloudRecording: false, autoReplyPending: false }), "speak");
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

test("speech controller reports actual start/end and applies locale", async () => {
  const utterances = [];
  const events = [];
  const controller = createSpeechOutputController({
    speechSynthesis: { speak(utterance) { utterances.push(utterance); }, cancel() {} },
    createUtterance: (text) => ({ text }),
  });
  const pending = controller.speak("नमस्ते", { lang: "hi-IN", onStart: () => events.push("start"), onEnd: () => events.push("end") });
  assert.equal(utterances[0].lang, "hi-IN");
  utterances[0].onstart();
  utterances[0].onend();
  assert.deepEqual(events, ["start", "end"]);
  assert.deepEqual(await pending, { status: "ended" });
});

test("barge-in settles pending speech and ignores callbacks from an interrupted utterance", async () => {
  const utterances = [];
  let cancellations = 0;
  const events = [];
  const controller = createSpeechOutputController({
    speechSynthesis: { speak(utterance) { utterances.push(utterance); }, cancel() { cancellations += 1; } },
    createUtterance: (text) => ({ text }),
  });
  const pending = controller.speak("first", { onEnd: () => events.push("stale-end") });
  controller.cancel();
  assert.deepEqual(await pending, { status: "cancelled" });
  utterances[0].onend();
  assert.deepEqual(events, []);
  assert.equal(cancellations, 2); // one replacement-safe cancel at start, one explicit barge-in
});

test("speech controller settles when browser TTS throws or reports an error", async () => {
  const failed = createSpeechOutputController({
    speechSynthesis: { speak() { throw new Error("unavailable"); }, cancel() {} },
    createUtterance: (text) => ({ text }),
  });
  const errorEvents = [];
  assert.deepEqual(await failed.speak("hello", { onError: (event) => errorEvents.push(event.error) }), { status: "error" });
  assert.deepEqual(errorEvents, ["synthesis-failed"]);

  let utterance;
  const controlled = createSpeechOutputController({
    speechSynthesis: { speak(value) { utterance = value; }, cancel() {} },
    createUtterance: (text) => ({ text }),
  });
  const pending = controlled.speak("hello");
  utterance.onerror({ error: "audio-busy" });
  assert.deepEqual(await pending, { status: "error" });
});
