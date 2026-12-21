import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beginVoiceTurn, browserSpeechInputFallback, canApplyRecognitionResult, canApplyVoiceResult, cancelSpeechOutput, collectNewFinalSpeechSegments, createHandsFreeOpeningGate, createPushToTalkController, createRecognitionRestartController, createSpeechOutputController, createVoiceMediaRequestController, createVoiceTurnLifecycle, handsFreeRecognitionRestartDelay, hasBrowserSpeechRecognition, isExpectedSpeechCancellation, isTerminalSpeechError, keepCurrentVoiceStreamOrStop, recognitionActivityState, recognitionUnavailableAction, releaseSpeechRecognition, replyEffectAction, shouldAutoSubmitRecognizedTranscript, shouldOfferHandsFreeSpeechRecovery, shouldOfferSpeechRetry, shouldReplayAfterSpeechCancellation, shouldReplaySpokenReply, shouldRestartAfterSpeechError, shouldResumeHandsFreeAfterSpeech, shouldStopManualCaptureForReply, shouldStopVoiceForInputModeChange, speechReplyToggleAction, startSpeechRecognitionAfterBargeIn, stopSpeechRecognitionAndCollectFinalResult } from "./voiceLifecycle.mjs";

const componentSource = readFileSync(new URL("./InterviewVoiceControls.tsx", import.meta.url), "utf8");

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

test("unsupported recognition stops hands-free mode while preserving manual fallback", () => {
  assert.equal(hasBrowserSpeechRecognition({ SpeechRecognition: function SpeechRecognition() {} }), true);
  assert.equal(hasBrowserSpeechRecognition({ webkitSpeechRecognition: function WebkitSpeechRecognition() {} }), true);
  assert.equal(hasBrowserSpeechRecognition({}), false);
  assert.equal(recognitionUnavailableAction(true), "stop-hands-free");
  assert.equal(recognitionUnavailableAction(false), "keep-manual-fallback");
  assert.match(browserSpeechInputFallback(false), /type your answer.*Send response/i);
  assert.equal(browserSpeechInputFallback(true), "");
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

test("turning spoken replies off cancels the active utterance; turning them on leaves output idle", async () => {
  let utterance;
  let cancellations = 0;
  const output = createSpeechOutputController({
    speechSynthesis: { speak(value) { utterance = value; }, cancel() { cancellations += 1; } },
    createUtterance: (text) => ({ text }),
  });
  const pending = output.speak("interviewer follow-up");
  const disable = speechReplyToggleAction(true);
  assert.deepEqual(disable, { enabled: false, cancelCurrentSpeech: true });
  if (disable.cancelCurrentSpeech) output.cancel();
  assert.deepEqual(await pending, { status: "cancelled" });
  utterance.onend();
  assert.equal(output.hasPending(), false);
  const enable = speechReplyToggleAction(false);
  assert.deepEqual(enable, { enabled: true, cancelCurrentSpeech: false });
  assert.equal(cancellations, 2); // start replacement safety + explicit disable
});

test("reply effect defers during auto-turn TTS so it cannot cancel the awaited AI reply", () => {
  assert.equal(replyEffectAction({ listening: false, cloudRecording: false, autoReplyPending: true }), "defer");
  assert.equal(replyEffectAction({ listening: true, cloudRecording: false, autoReplyPending: true }), "cancel");
  assert.equal(replyEffectAction({ listening: false, cloudRecording: true, autoReplyPending: false }), "cancel");
  assert.equal(replyEffectAction({ listening: false, cloudRecording: false, autoReplyPending: false }), "speak");
});

test("hands-free recognition resumes only after required AI follow-up playback completes", () => {
  assert.equal(shouldResumeHandsFreeAfterSpeech({ status: "ended", autoConversation: true, speakReplies: true }), true);
  assert.equal(shouldResumeHandsFreeAfterSpeech({ status: "error", autoConversation: true, speakReplies: true }), false);
  assert.equal(shouldResumeHandsFreeAfterSpeech({ status: "timeout", autoConversation: true, speakReplies: true }), false);
  assert.equal(shouldResumeHandsFreeAfterSpeech({ status: "cancelled", autoConversation: true, speakReplies: true }), false);
  assert.equal(shouldResumeHandsFreeAfterSpeech({ status: "unavailable", autoConversation: true, speakReplies: true }), false);
  assert.equal(shouldResumeHandsFreeAfterSpeech({ status: "cancelled", autoConversation: true, speakReplies: false }), true);
  assert.equal(shouldResumeHandsFreeAfterSpeech({ status: "ended", autoConversation: false, speakReplies: true }), false);
  assert.match(componentSource, /return speechOutput\.current\.speak\(text, \{/);
  assert.match(componentSource, /continueHandsFreeAfterSpeech\(interviewerReply, playbackStatus \?\? "unavailable"\)/);
  assert.match(componentSource, /The AI follow-up was not played to completion[\s\S]*?listening is paused/);
});

test("hands-free capture allows an AI playback tail to clear before reopening recognition", () => {
  assert.equal(handsFreeRecognitionRestartDelay({ speechPlaybackEnded: true }), 650);
  assert.equal(handsFreeRecognitionRestartDelay({ speechPlaybackEnded: false }), 150);
  assert.match(componentSource, /scheduleHandsFreeListening\(handsFreeRecognitionRestartDelay\(\{ speechPlaybackEnded: status === "ended" && speakRepliesRef\.current \}\)\)/);
  assert.match(componentSource, /speechPlaybackEnded: Boolean\(speakRepliesRef\.current && text\.trim\(\) && lastCompletedSpokenReply\.current === text\)/);
});

test("failed or expected-canceled AI speech leaves hands-free paused with a visible retry", async () => {
  for (const status of ["error", "timeout", "cancelled", "unavailable"]) {
    assert.equal(shouldOfferHandsFreeSpeechRecovery({ status, speakReplies: true }), true);
    assert.equal(shouldResumeHandsFreeAfterSpeech({ status, autoConversation: true, speakReplies: true }), false);
  }
  assert.equal(shouldOfferHandsFreeSpeechRecovery({ status: "ended", speakReplies: true }), false);
  assert.equal(shouldOfferHandsFreeSpeechRecovery({ status: "cancelled", speakReplies: false }), false);
  assert.match(componentSource, /shouldOfferHandsFreeSpeechRecovery\(\{ status, speakReplies: speakRepliesRef\.current \}\)/);
  assert.match(componentSource, /setSpeechRetryForReply\(text\)/);

  let utterance;
  const output = createSpeechOutputController({
    speechSynthesis: { speak(value) { utterance = value; }, cancel() {} },
    createUtterance: (text) => ({ text }),
  });
  const pending = output.speak("Can you explain the tradeoff?");
  utterance.onerror({ error: "canceled" });
  const playback = await pending;
  assert.deepEqual(playback, { status: "error" });
  assert.equal(shouldOfferHandsFreeSpeechRecovery({ status: playback.status, speakReplies: true }), true);
});

test("a manual voice capture stops for a new spoken AI reply without interrupting hands-free or cloud turns", () => {
  const manualReply = { listening: true, cloudRecording: false, autoConversation: false, autoReplyPending: false, hasNewReply: true, canSpeak: true, speechAvailable: true, speakReplies: true };
  assert.equal(shouldStopManualCaptureForReply(manualReply), true);
  assert.equal(shouldStopManualCaptureForReply({ ...manualReply, autoConversation: true }), false);
  assert.equal(shouldStopManualCaptureForReply({ ...manualReply, cloudRecording: true }), false);
  assert.equal(shouldStopManualCaptureForReply({ ...manualReply, autoReplyPending: true }), false);
  assert.equal(shouldStopManualCaptureForReply({ ...manualReply, hasNewReply: false }), false);
  assert.equal(shouldStopManualCaptureForReply({ ...manualReply, speakReplies: false }), false);
  assert.equal(shouldStopManualCaptureForReply({ ...manualReply, speechAvailable: false }), false);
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

test("ending or replacing a voice turn makes late AI completions stale", () => {
  const lifecycle = createVoiceTurnLifecycle();
  const pendingTurn = lifecycle.begin();
  assert.equal(lifecycle.isCurrent(pendingTurn), true);

  lifecycle.invalidate(); // user ends hands-free while the AI request is pending
  assert.equal(lifecycle.isCurrent(pendingTurn), false);

  const replacementTurn = lifecycle.begin();
  assert.equal(lifecycle.isCurrent(pendingTurn), false);
  assert.equal(lifecycle.isCurrent(replacementTurn), true);
});

test("starting the AI turn cancels a queued hands-free microphone restart", () => {
  let timer;
  let restarted = false;
  const restart = createRecognitionRestartController(
    (callback) => { timer = callback; return 1; },
    () => { timer = null; },
  );
  const lifecycle = createVoiceTurnLifecycle();
  restart.schedule(() => true, () => { restarted = true; });

  const turnId = beginVoiceTurn(restart, lifecycle);
  timer?.();

  assert.equal(lifecycle.isCurrent(turnId), true);
  assert.equal(restarted, false);
});

test("push-to-talk starts once, tolerates repeated events, and stops after all hold sources release", () => {
  const ptt = createPushToTalkController();
  assert.equal(ptt.press("pointer"), "start");
  assert.equal(ptt.press("pointer"), "unchanged");
  assert.equal(ptt.press("space"), "held");
  assert.equal(ptt.release("pointer"), "held");
  assert.equal(ptt.isActive(), true);
  assert.equal(ptt.release("space"), "stop");
  assert.equal(ptt.isActive(), false);
  assert.equal(ptt.release("space"), "unchanged");
});

test("push-to-talk cancellation is idempotent for pointer cancellation and blur cleanup", () => {
  const ptt = createPushToTalkController();
  assert.equal(ptt.press("pointer"), "start");
  assert.equal(ptt.cancel(), "stop");
  assert.equal(ptt.cancel(), "unchanged");
  assert.equal(ptt.isActive(), false);
});

test("push-to-talk recognized speech stays in the editable answer and never auto-submits", () => {
  assert.equal(shouldAutoSubmitRecognizedTranscript(false, true), false);
  assert.equal(shouldAutoSubmitRecognizedTranscript(false, false), false);
  assert.equal(shouldAutoSubmitRecognizedTranscript(true, true), false);
  assert.equal(shouldAutoSubmitRecognizedTranscript(true, false), true);
});

test("switching input mode stops hands-free VAD during recognition pauses", () => {
  assert.equal(shouldStopVoiceForInputModeChange({ handsFreeEnabled: true, listening: false }), true);
  assert.equal(shouldStopVoiceForInputModeChange({ handsFreeEnabled: false, listening: true }), true);
  assert.equal(shouldStopVoiceForInputModeChange({ handsFreeEnabled: false, listening: false }), false);
});

test("replayed final recognition snapshots do not duplicate transcript segments or VAD submissions", () => {
  const seen = new Set();
  const firstSnapshot = [
    { isFinal: true, 0: { transcript: "yes" } },
    { isFinal: true, 0: { transcript: "yes" } },
  ];
  const replayedSnapshot = [
    ...firstSnapshot,
    { isFinal: true, 0: { transcript: "and then I fixed it" } },
  ];
  assert.deepEqual(collectNewFinalSpeechSegments(firstSnapshot, seen), ["yes", "yes"]);
  assert.deepEqual(collectNewFinalSpeechSegments(replayedSnapshot, seen), ["and then I fixed it"]);
  assert.deepEqual(collectNewFinalSpeechSegments(replayedSnapshot, seen), []);
});

test("late microphone permission results are stale after cancel or unmount", () => {
  const requests = createVoiceMediaRequestController();
  const first = requests.begin();
  requests.invalidate();
  assert.equal(requests.isCurrent(first), false);
  const replacement = requests.begin();
  assert.equal(requests.isCurrent(replacement), true);
  requests.invalidate();
  assert.equal(requests.isCurrent(replacement), false);
});

test("a stale cloud microphone stream is stopped and a current stream remains owned", () => {
  let stops = 0;
  const stream = { getTracks: () => [{ stop: () => { stops += 1; } }, { stop: () => { stops += 1; } }] };
  assert.equal(keepCurrentVoiceStreamOrStop(stream, () => false), false);
  assert.equal(stops, 2);
  assert.equal(keepCurrentVoiceStreamOrStop(stream, () => true), true);
  assert.equal(stops, 2);
});

test("cloud transcription results are applied only to the mounted current capture", () => {
  assert.equal(canApplyVoiceResult({ componentMounted: true, requestIsCurrent: true }), true);
  assert.equal(canApplyVoiceResult({ componentMounted: false, requestIsCurrent: true }), false);
  assert.equal(canApplyVoiceResult({ componentMounted: true, requestIsCurrent: false }), false);
  assert.match(componentSource, /canApplyVoiceResult\(\{ componentMounted: componentMounted\.current, requestIsCurrent: cloudCaptureRequest\.current\.isCurrent\(requestId\) \}\)/);
});

test("session or account changes cancel recognition, pending silence submission, recording and stale turns", () => {
  assert.match(componentSource, /const previous = voiceIdentity\.current/);
  assert.match(componentSource, /previous\.accessToken === accessToken && previous\.sessionId === sessionId/);
  assert.match(componentSource, /voiceTurnLifecycle\.current\.invalidate\(\)/);
  assert.match(componentSource, /silenceSubmitter\.current\?\.cancel\(\)/);
  assert.match(componentSource, /cloudCaptureRequest\.current\.invalidate\(\)/);
  assert.match(componentSource, /microphoneStream\.current\?\.getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/);
});

test("push-to-talk interruption clears the pending auto reply so later replies are not deferred", () => {
  const start = componentSource.indexOf("function beginPushToTalk(");
  const end = componentSource.indexOf("function endPushToTalk(", start);
  assert.ok(start >= 0 && end > start, "the push-to-talk interruption handler exists");
  const handler = componentSource.slice(start, end);
  assert.match(handler, /voiceTurnLifecycle\.current\.invalidate\(\);[\s\S]*?autoReplyPending\.current = false;/);
  assert.equal(replyEffectAction({ listening: false, cloudRecording: false, autoReplyPending: false }), "speak");
});

test("hands-free recognition starts after AI speech completes and auto-submits only final speech after silence", () => {
  assert.match(componentSource, /canApplyRecognitionResult\(\{ componentMounted: componentMounted\.current, isCurrentRecognizer: recognition\.current === instance, isStoppingRecognizer: stoppingRecognition\.current === instance \}\)/);
  assert.match(componentSource, /instance\.onresult = \(event\) => \{\s*if \(!canApplyRecognitionResult/);
  assert.match(componentSource, /collectNewFinalSpeechSegments\(event\.results, seenFinalIndexes\)/);
  assert.match(componentSource, /shouldAutoSubmitRecognizedTranscript\(autoConversationRef\.current, pushToTalkRef\.current\.isActive\(\)\)/);
  assert.match(componentSource, /silenceSubmitter\.current\?\.add\(transcript\)/);
  assert.match(componentSource, /void speakAutoReply\(text\)\.then\(\(playback\) => \{[\s\S]*?continueHandsFreeAfterSpeech\(text, playback\.status\)/);
  assert.match(componentSource, /await speakAutoReply\(interviewerReply\)/);
  assert.match(componentSource, /restartController\.current\?\.schedule\(\(\) => autoConversationRef\.current/);
  assert.match(componentSource, /onVoiceSubmit\?: \(transcript: string\) => Promise<string \| void>/);
  assert.match(componentSource, /if \(enabled\) \{[\s\S]*?releaseSpeechRecognition\(current, "abort"\)[\s\S]*?continueHandsFreeAfterOpening\(openingReply\)/);
  assert.match(componentSource, /disabled=\{!onVoiceSubmit \|\| \(!autoConversation && !canSpeak\)/);
});

test("late recognition results are discarded after stop, replacement, or component cleanup", () => {
  assert.equal(canApplyRecognitionResult({ componentMounted: true, isCurrentRecognizer: true }), true);
  assert.equal(canApplyRecognitionResult({ componentMounted: true, isCurrentRecognizer: false, isStoppingRecognizer: true }), true, "intentional manual stop may receive the browser's final result flush");
  assert.equal(canApplyRecognitionResult({ componentMounted: true, isCurrentRecognizer: false }), false);
  assert.equal(canApplyRecognitionResult({ componentMounted: false, isCurrentRecognizer: true }), false);
  assert.equal(canApplyRecognitionResult({ componentMounted: false, isCurrentRecognizer: false, isStoppingRecognizer: true }), false, "unmount rejects a pending result");
});

test("opening speech canceled by enabling hands-free is replayed before recognition resumes", () => {
  assert.equal(shouldReplaySpokenReply({ text: "Tell me about your project.", lastSpoken: "Tell me about your project.", lastCompleted: "", hasPending: false }), true);
  assert.equal(shouldReplaySpokenReply({ text: "Tell me about your project.", lastSpoken: "Tell me about your project.", lastCompleted: "Tell me about your project.", hasPending: false }), false);
  assert.equal(shouldReplaySpokenReply({ text: "Tell me about your project.", lastSpoken: "Tell me about your project.", lastCompleted: "", hasPending: true }), false);
  assert.equal(shouldReplaySpokenReply({ text: "What did you learn?", lastSpoken: "Tell me about your project.", lastCompleted: "", hasPending: false }), true);
  assert.equal(shouldReplayAfterSpeechCancellation({ status: "cancelled", text: "Tell me about your project.", lastSpoken: "Tell me about your project.", lastCompleted: "", speakReplies: true }), true);
  assert.equal(shouldReplayAfterSpeechCancellation({ status: "ended", text: "Tell me about your project.", lastSpoken: "Tell me about your project.", lastCompleted: "", speakReplies: true }), false);
  assert.equal(shouldReplayAfterSpeechCancellation({ status: "cancelled", text: "Tell me about your project.", lastSpoken: "Tell me about your project.", lastCompleted: "", speakReplies: false }), false);
  assert.match(componentSource, /onEnd: \(\) => \{ lastCompletedSpokenReply\.current = text; setVoiceState\("idle"\); \}/);
  assert.match(componentSource, /shouldReplaySpokenReply\(\{ text, lastSpoken: lastSpokenReply\.current, lastCompleted: lastCompletedSpokenReply\.current, hasPending: output\.hasPending\(\) \}\)/);
  assert.match(componentSource, /shouldReplayAfterSpeechCancellation\(\{[\s\S]*?status: result\.status[\s\S]*?speakReplies: speakRepliesRef\.current/);
});

test("a pending opening canceled during the hands-free toggle is replayed; completed playback is not repeated", async () => {
  let utterance;
  let lastCompleted = "";
  const controller = createSpeechOutputController({
    speechSynthesis: { speak(value) { utterance = value; }, cancel() {} },
    createUtterance: (text) => ({ text }),
  });
  const text = "Tell me about your project.";
  const initial = controller.speak(text, { onEnd: () => { lastCompleted = text; } });
  const pendingDecision = controller.waitForCurrent().then((result) => shouldReplayAfterSpeechCancellation({
    status: result.status, text, lastSpoken: text, lastCompleted, speakReplies: true,
  }));
  controller.cancel(); // the previous reply effect cleanup runs as hands-free state changes
  assert.deepEqual(await initial, { status: "cancelled" });
  assert.equal(await pendingDecision, true, "recognition must wait until the opening question is replayed");

  const completed = controller.speak(text, { onEnd: () => { lastCompleted = text; } });
  utterance.onend();
  assert.deepEqual(await completed, { status: "ended" });
  assert.equal(shouldReplaySpokenReply({ text, lastSpoken: text, lastCompleted, hasPending: false }), false);
});

test("recognition cleanup clears callbacks and aborts an errored capture", () => {
  const events = [];
  const recognition = { onresult() {}, onstart() {}, onerror() {}, onend() {}, stop: () => events.push("stop"), abort: () => events.push("abort") };
  assert.equal(releaseSpeechRecognition(recognition, "abort"), true);
  assert.deepEqual([recognition.onresult, recognition.onstart, recognition.onerror, recognition.onend], [null, null, null, null]);
  assert.deepEqual(events, ["abort"]);
  assert.equal(releaseSpeechRecognition(null), false);
});

test("interviewer activity follows actual current recognition start/end events", () => {
  assert.equal(recognitionActivityState("start", true), "listening");
  assert.equal(recognitionActivityState("start", false), null, "a stale recognizer cannot claim the mic");
  assert.equal(recognitionActivityState("end", true), "idle", "normal pauses are idle while restart is pending");
  assert.equal(recognitionActivityState("error", true), "idle");
  assert.equal(recognitionActivityState("end", false), null);
});

test("manual stop preserves final result delivery until onend, then removes handlers", () => {
  const events = [];
  const recognition = {
    onresult: () => events.push("final-result"),
    onerror: () => events.push("error"),
    onend: () => events.push("ended"),
    stop: () => events.push("stop"),
  };
  assert.equal(stopSpeechRecognitionAndCollectFinalResult(recognition, () => events.push("cleanup")), true);
  assert.deepEqual(events, ["stop"]);
  assert.equal(typeof recognition.onresult, "function");
  recognition.onresult({});
  recognition.onend({});
  assert.deepEqual(events, ["stop", "final-result", "ended", "cleanup"]);
  assert.deepEqual([recognition.onresult, recognition.onerror, recognition.onend], [null, null, null]);
});

test("manual stop applies the browser's final result before releasing the stopped-recognizer allowance", () => {
  let currentRecognizer = null;
  let stoppingRecognizer = null;
  let transcript = "";
  const instance = {
    onresult: null,
    onstart: null,
    onerror: null,
    onend: null,
    stop() {
      this.onresult?.({ results: [{ isFinal: true, 0: { transcript: "final words" } }] });
      this.onend?.();
    },
  };
  instance.onresult = (event) => {
    if (!canApplyRecognitionResult({ componentMounted: true, isCurrentRecognizer: currentRecognizer === instance, isStoppingRecognizer: stoppingRecognizer === instance })) return;
    transcript = collectNewFinalSpeechSegments(event.results).join(" ");
  };
  instance.onend = () => {};
  currentRecognizer = instance;
  currentRecognizer = null;
  stoppingRecognizer = instance;
  stopSpeechRecognitionAndCollectFinalResult(instance, () => { stoppingRecognizer = null; });

  assert.equal(transcript, "final words");
  assert.equal(stoppingRecognizer, null);
  assert.equal(instance.onresult, null);
});

test("intentional speech cancellation is distinct from playback failure", () => {
  assert.equal(isExpectedSpeechCancellation("canceled"), true);
  assert.equal(isExpectedSpeechCancellation("interrupted"), true);
  assert.equal(isExpectedSpeechCancellation("audio-busy"), false);
  assert.equal(shouldOfferSpeechRetry("canceled"), false);
  assert.equal(shouldOfferSpeechRetry("interrupted"), false);
  assert.equal(shouldOfferSpeechRetry("audio-busy"), true);
  assert.equal(shouldOfferSpeechRetry("synthesis-failed"), true);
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

test("speech watchdog settles a browser utterance that never sends end or error", async () => {
  let utterance;
  let fireTimeout;
  let cleared = false;
  let cancellations = 0;
  const errors = [];
  const controller = createSpeechOutputController({
    speechSynthesis: { speak(value) { utterance = value; }, cancel() { cancellations += 1; } },
    createUtterance: (text) => ({ text }),
    timeoutMs: 5,
    setTimer: (callback) => { fireTimeout = callback; return 4; },
    clearTimer: (id) => { assert.equal(id, 4); cleared = true; },
  });
  const pending = controller.speak("Opening question", { onError: (event) => errors.push(event.error) });
  fireTimeout();

  assert.deepEqual(await pending, { status: "timeout" });
  assert.deepEqual(errors, ["speech-timeout"]);
  assert.equal(controller.hasPending(), false);
  assert.equal(controller.isSpeaking(), false);
  assert.equal(cancellations, 2, "the stalled native utterance is canceled after start-safe cleanup");
  assert.equal(cleared, true);
  utterance.onend();
  assert.deepEqual(errors, ["speech-timeout"], "late end events do not schedule a duplicate recovery");
});

test("hands-free gate waits for a pending opening question and cannot reopen after stop", () => {
  const gate = createHandsFreeOpeningGate();
  assert.equal(gate.start({ canSpeak: true, reply: "" }), "waiting-opening");
  assert.equal(gate.isWaiting(), true);
  assert.equal(gate.openingAvailable(""), false);
  assert.equal(gate.openingAvailable("Tell me about your experience."), true);
  assert.equal(gate.isWaiting(), false);
  assert.equal(gate.start({ canSpeak: true, reply: "Welcome" }), "ready");
  assert.equal(gate.start({ canSpeak: false, reply: "" }), "ready");
  assert.equal(gate.start({ canSpeak: true, reply: "" }), "waiting-opening");
  gate.stop();
  assert.equal(gate.openingAvailable("Late opening question"), false);
  assert.equal(gate.isWaiting(), false);
});

test("hands-free can wait for an opening utterance without starting recognition early", async () => {
  let utterance;
  const controller = createSpeechOutputController({
    speechSynthesis: { speak(value) { utterance = value; }, cancel() {} },
    createUtterance: (text) => ({ text }),
  });
  const spoken = controller.speak("Opening question");
  utterance.onstart();
  assert.equal(controller.isSpeaking(), true);
  let resumed = false;
  const wait = controller.waitForCurrent().then(() => { resumed = true; });
  await Promise.resolve();
  assert.equal(resumed, false);
  utterance.onend();
  await Promise.all([spoken, wait]);
  assert.equal(resumed, true);
  assert.equal(controller.isSpeaking(), false);
});
