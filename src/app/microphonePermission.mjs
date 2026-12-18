export function isMicrophonePermissionDenied(error) {
  const name = error && typeof error === "object" ? error.name : "";
  return name === "NotAllowedError" || name === "SecurityError";
}

export function isSpeechRecognitionPermissionDenied(error) {
  return error === "not-allowed" || error === "service-not-allowed";
}
