/** Finish AudioContext resume only while the component still owns the microphone stream. */
export async function resumeAudioContextWhileCurrent(context, stream, isCurrent) {
  await context.resume();
  const hasLiveAudioTrack = stream.getAudioTracks().some((track) => track.readyState !== "ended");
  if (isCurrent() && hasLiveAudioTrack) return true;
  stream.getTracks().forEach((track) => track.stop());
  try { await context.close(); } catch { /* The owner may already have closed it during unmount. */ }
  return false;
}
