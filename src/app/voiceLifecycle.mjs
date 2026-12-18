export function isTerminalSpeechError(error) {
  return error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture";
}
