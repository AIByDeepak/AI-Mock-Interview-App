/** Release browser media resources; injectable cancellation keeps this testable in Node. */
export function releaseMediaResources({ stream, audioContext, animationFrame }, cancelFrame = globalThis.cancelAnimationFrame) {
  if (animationFrame !== null && animationFrame !== undefined) cancelFrame?.(animationFrame);
  stream?.getTracks().forEach((track) => track.stop());
  return audioContext?.close();
}
