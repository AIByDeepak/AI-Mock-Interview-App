/** Release browser media resources; injectable cancellation keeps this testable in Node. */
export function releaseMediaResources({ stream, audioContext, animationFrame }, cancelFrame = globalThis.cancelAnimationFrame) {
  if (animationFrame !== null && animationFrame !== undefined) {
    try { cancelFrame?.(animationFrame); } catch { /* Continue releasing the remaining resources. */ }
  }
  try {
    for (const track of stream?.getTracks?.() ?? []) {
      try { track?.stop?.(); } catch { /* A failed track stop must not strand sibling tracks or audio. */ }
    }
  } catch { /* A partially released stream can still leave its AudioContext closed. */ }
  try {
    const closing = audioContext?.close?.();
    return closing && typeof closing.then === "function" ? Promise.resolve(closing).catch(() => undefined) : closing;
  } catch {
    return undefined;
  }
}
