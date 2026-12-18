export function isTerminalSpeechError(error) {
  return error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture";
}

export function cancelSpeechOutput(speechSynthesis) {
  if (!speechSynthesis || typeof speechSynthesis.cancel !== "function") return false;
  speechSynthesis.cancel();
  return true;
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
