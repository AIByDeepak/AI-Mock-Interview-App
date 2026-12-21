export function isTerminalSpeechError(error) {
  return error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture";
}

export function hasBrowserSpeechRecognition(browser) {
  return typeof browser?.SpeechRecognition === "function" || typeof browser?.webkitSpeechRecognition === "function";
}

export function browserSpeechInputFallback(recognitionAvailable) {
  return recognitionAvailable
    ? ""
    : "Browser voice input is unavailable. Type your answer in the response box and choose Send response.";
}

export function recognitionUnavailableAction(handsFreeEnabled) {
  return handsFreeEnabled ? "stop-hands-free" : "keep-manual-fallback";
}

/** Only a current recognizer's actual start event means the UI may report listening. */
export function recognitionActivityState(event, isCurrent) {
  if (!isCurrent) return null;
  if (event === "start") return "listening";
  if (event === "end" || event === "error") return "idle";
  return null;
}

/** `no-speech` is a normal hands-free pause; keep capture alive for the next answer. */
export function shouldRestartAfterSpeechError(error, handsFreeEnabled) {
  return handsFreeEnabled && error === "no-speech";
}

export function cancelSpeechOutput(speechSynthesis) {
  if (!speechSynthesis || typeof speechSynthesis.cancel !== "function") return false;
  speechSynthesis.cancel();
  return true;
}

export function speechReplyToggleAction(enabled) {
  return { enabled: !enabled, cancelCurrentSpeech: Boolean(enabled) };
}

/** Serializes browser TTS, settles interrupted/stalled promises, and ignores stale utterance events. */
export function createSpeechOutputController({ speechSynthesis, createUtterance, timeoutMs = 45_000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let generation = 0;
  let resolveCurrent = null;
  let currentPromise = Promise.resolve({ status: "idle" });
  let speaking = false;
  let currentTimer = null;
  const settle = (result) => {
    if (currentTimer !== null) clearTimer(currentTimer);
    currentTimer = null;
    const resolve = resolveCurrent;
    resolveCurrent = null;
    speaking = false;
    resolve?.(result);
  };
  const cancel = () => {
    generation += 1;
    settle({ status: "cancelled" });
    cancelSpeechOutput(speechSynthesis);
  };
  return {
    speak(text, { lang, onStart, onEnd, onError } = {}) {
      if (!speechSynthesis || typeof speechSynthesis.speak !== "function" || typeof createUtterance !== "function") {
        return Promise.resolve({ status: "unavailable" });
      }
      cancel();
      const currentGeneration = generation;
      currentPromise = new Promise((resolve) => {
        resolveCurrent = resolve;
        let finished = false;
        const isCurrent = () => currentGeneration === generation;
        const finish = (status) => {
          if (!isCurrent() || finished) return;
          finished = true;
          settle({ status });
        };
        try {
          const utterance = createUtterance(text);
          if (lang) utterance.lang = lang;
          currentTimer = setTimer(() => {
            if (!isCurrent() || finished) return;
            onError?.({ error: "speech-timeout" });
            finish("timeout");
            cancelSpeechOutput(speechSynthesis);
          }, Math.max(1, timeoutMs));
          utterance.onstart = (event) => { if (isCurrent() && !finished) { speaking = true; onStart?.(event); } };
          utterance.onend = (event) => {
            if (!isCurrent() || finished) return;
            onEnd?.(event);
            finish("ended");
          };
          utterance.onerror = (event) => {
            if (!isCurrent() || finished) return;
            onError?.(event);
            finish("error");
          };
          speechSynthesis.speak(utterance);
        } catch (error) {
          if (isCurrent()) {
            onError?.({ error: "synthesis-failed", cause: error });
            finish("error");
          }
        }
      });
      return currentPromise;
    },
    cancel,
    isSpeaking: () => speaking,
    hasPending: () => resolveCurrent !== null,
    waitForCurrent: () => currentPromise,
  };
}

/** Keeps hands-free capture closed until a pending opening question is available. */
export function createHandsFreeOpeningGate() {
  let active = false;
  let waitingForOpening = false;
  return {
    start({ canSpeak, reply }) {
      active = true;
      waitingForOpening = Boolean(canSpeak && !String(reply ?? "").trim());
      return waitingForOpening ? "waiting-opening" : "ready";
    },
    openingAvailable(reply) {
      if (!active || !waitingForOpening || !String(reply ?? "").trim()) return false;
      waitingForOpening = false;
      return true;
    },
    stop() {
      active = false;
      waitingForOpening = false;
    },
    isWaiting: () => active && waitingForOpening,
  };
}

/** Auto-turn speech is spoken by the turn handler, so the reply effect must defer. */
export function replyEffectAction({ listening, cloudRecording, autoReplyPending }) {
  if (listening || cloudRecording) return "cancel";
  if (autoReplyPending) return "defer";
  return "speak";
}

/** Replay a reply canceled before its end event; do not repeat one already heard completely. */
export function shouldReplaySpokenReply({ text, lastSpoken, lastCompleted, hasPending }) {
  const reply = String(text ?? "").trim();
  if (!reply || (hasPending && lastSpoken === reply)) return false;
  return lastSpoken !== reply || lastCompleted !== reply;
}

export function shouldReplayAfterSpeechCancellation({ status, text, lastSpoken, lastCompleted, speakReplies }) {
  return status === "cancelled" && Boolean(speakReplies)
    && shouldReplaySpokenReply({ text, lastSpoken, lastCompleted, hasPending: false });
}

/** Keep hands-free recognition paused until required interviewer speech actually finishes. */
export function shouldResumeHandsFreeAfterSpeech({ status, autoConversation, speakReplies }) {
  return Boolean(autoConversation && (!speakReplies || status === "ended"));
}

export const HANDS_FREE_RECOGNITION_RESTART_DELAY_MS = 150;
export const HANDS_FREE_POST_TTS_ECHO_GUARD_MS = 650;

/** Let the playback tail clear before opening the microphone to avoid capturing the AI's final words. */
export function handsFreeRecognitionRestartDelay({ speechPlaybackEnded }) {
  return speechPlaybackEnded ? HANDS_FREE_POST_TTS_ECHO_GUARD_MS : HANDS_FREE_RECOGNITION_RESTART_DELAY_MS;
}

/** If speech is required for hands-free, any incomplete playback needs a visible recovery action. */
export function shouldOfferHandsFreeSpeechRecovery({ status, speakReplies }) {
  return Boolean(speakReplies && status !== "ended");
}

/** Manual speech capture must stop before a new interviewer reply is spoken. */
export function shouldStopManualCaptureForReply({ listening, cloudRecording, autoConversation, autoReplyPending, hasNewReply, canSpeak, speechAvailable, speakReplies }) {
  return Boolean(listening && !cloudRecording && !autoConversation && !autoReplyPending && hasNewReply && canSpeak && speechAvailable && speakReplies);
}

/** Stop interviewer speech before opening the microphone to prevent TTS echo capture. */
export function startSpeechRecognitionAfterBargeIn(recognition, speechSynthesis) {
  if (!recognition || typeof recognition.start !== "function") return false;
  cancelSpeechOutput(speechSynthesis);
  recognition.start();
  return true;
}

/** Owns one deferred auto-restart so stop, error, and unmount can cancel it. */
export function createRecognitionRestartController(setTimer = setTimeout, clearTimer = clearTimeout) {
  let timer = null;
  return {
    schedule(shouldRestart, restart, delayMs = 150) {
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        if (shouldRestart()) restart();
      }, delayMs);
    },
    cancel() {
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
  };
}

/** Invalidates late AI turn completions when the user ends or replaces a voice turn. */
export function createVoiceTurnLifecycle() {
  let generation = 0;
  return {
    begin() { return ++generation; },
    invalidate() { generation += 1; },
    isCurrent(turnId) { return turnId === generation; },
  };
}

/** Close the recognition-restart window before handing the microphone to an AI turn. */
export function beginVoiceTurn(restartController, lifecycle) {
  restartController?.cancel();
  return lifecycle.begin();
}

/** Track simultaneous pointer/keyboard holds and emit one start/stop per listening interval. */
export function createPushToTalkController() {
  const heldSources = new Set();
  return {
    press(source) {
      if (!source || heldSources.has(source)) return "unchanged";
      const wasActive = heldSources.size > 0;
      heldSources.add(source);
      return wasActive ? "held" : "start";
    },
    release(source) {
      if (!heldSources.delete(source)) return "unchanged";
      return heldSources.size === 0 ? "stop" : "held";
    },
    cancel() {
      if (heldSources.size === 0) return "unchanged";
      heldSources.clear();
      return "stop";
    },
    isActive: () => heldSources.size > 0,
  };
}

/** Makes late getUserMedia results harmless after cancel, replacement, or unmount. */
export function createVoiceMediaRequestController() {
  let generation = 0;
  return {
    begin() { return ++generation; },
    invalidate() { generation += 1; },
    isCurrent(requestId) { return requestId === generation; },
  };
}

/** Accept only a current capture result; stop every track on a late result. */
export function keepCurrentVoiceStreamOrStop(stream, isCurrent) {
  if (isCurrent()) return true;
  stream?.getTracks?.().forEach((track) => track.stop());
  return false;
}

/** Apply an async transcription only while both the component and capture identity remain current. */
export function canApplyVoiceResult({ componentMounted, requestIsCurrent }) {
  return Boolean(componentMounted && requestIsCurrent);
}

/** Drop late speech-recognition events after stop, replacement, or unmount. */
export function canApplyRecognitionResult({ componentMounted, isCurrentRecognizer, isStoppingRecognizer = false }) {
  return Boolean(componentMounted && (isCurrentRecognizer || isStoppingRecognizer));
}

export function shouldAutoSubmitRecognizedTranscript(handsFreeEnabled, pushToTalkActive) {
  return Boolean(handsFreeEnabled && !pushToTalkActive);
}

/** Mode changes must cancel hands-free VAD even during a normal recognizer pause. */
export function shouldStopVoiceForInputModeChange({ handsFreeEnabled, listening }) {
  return Boolean(handsFreeEnabled || listening);
}

/** Return each final result index once per recognizer, even if a browser replays a result snapshot. */
export function collectNewFinalSpeechSegments(results, seenFinalIndexes = new Set()) {
  const segments = [];
  Array.from(results ?? []).forEach((result, index) => {
    if (!result?.isFinal || seenFinalIndexes.has(index)) return;
    seenFinalIndexes.add(index);
    const transcript = String(result[0]?.transcript ?? "").trim();
    if (transcript) segments.push(transcript);
  });
  return segments;
}

export function isExpectedSpeechCancellation(error) {
  return error === "canceled" || error === "interrupted";
}

export function shouldOfferSpeechRetry(error) {
  return Boolean(error) && !isExpectedSpeechCancellation(error);
}

export function releaseSpeechRecognition(recognition, action = "stop") {
  if (!recognition) return false;
  recognition.onresult = null;
  recognition.onstart = null;
  recognition.onerror = null;
  recognition.onend = null;
  if (action === "abort") recognition.abort();
  else recognition.stop();
  return true;
}

/** Stop manual capture while retaining onresult until the browser flushes its final result. */
export function stopSpeechRecognitionAndCollectFinalResult(recognition, onComplete) {
  if (!recognition) return false;
  const onend = recognition.onend;
  const cleanup = () => {
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    onComplete?.();
  };
  recognition.onerror = null;
  recognition.onend = (event) => {
    try { onend?.call(recognition, event); } finally { cleanup(); }
  };
  try { recognition.stop(); } catch { cleanup(); }
  return true;
}
