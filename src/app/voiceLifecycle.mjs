export function isTerminalSpeechError(error) {
  return error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture";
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

/** Serializes browser TTS, settles every interrupted promise, and ignores stale utterance events. */
export function createSpeechOutputController({ speechSynthesis, createUtterance }) {
  let generation = 0;
  let resolveCurrent = null;
  const settle = (result) => {
    const resolve = resolveCurrent;
    resolveCurrent = null;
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
      return new Promise((resolve) => {
        resolveCurrent = resolve;
        const isCurrent = () => currentGeneration === generation;
        const finish = (status) => {
          if (!isCurrent()) return;
          settle({ status });
        };
        try {
          const utterance = createUtterance(text);
          if (lang) utterance.lang = lang;
          utterance.onstart = (event) => { if (isCurrent()) onStart?.(event); };
          utterance.onend = (event) => {
            if (!isCurrent()) return;
            onEnd?.(event);
            finish("ended");
          };
          utterance.onerror = (event) => {
            if (!isCurrent()) return;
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
    },
    cancel,
  };
}

/** Auto-turn speech is spoken by the turn handler, so the reply effect must defer. */
export function replyEffectAction({ listening, cloudRecording, autoReplyPending }) {
  if (listening || cloudRecording) return "cancel";
  if (autoReplyPending) return "defer";
  return "speak";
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

export function isExpectedSpeechCancellation(error) {
  return error === "canceled" || error === "interrupted";
}

export function releaseSpeechRecognition(recognition, action = "stop") {
  if (!recognition) return false;
  recognition.onresult = null;
  recognition.onerror = null;
  recognition.onend = null;
  if (action === "abort") recognition.abort();
  else recognition.stop();
  return true;
}
