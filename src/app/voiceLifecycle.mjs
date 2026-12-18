export function isTerminalSpeechError(error) {
  return error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture";
}

export function cancelSpeechOutput(speechSynthesis) {
  if (!speechSynthesis || typeof speechSynthesis.cancel !== "function") return false;
  speechSynthesis.cancel();
  return true;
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
