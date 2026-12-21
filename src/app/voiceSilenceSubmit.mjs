export const VOICE_TURN_SILENCE_DELAY_MS = 2500;

export function createVoiceSilenceSubmitter({ delayMs = VOICE_TURN_SILENCE_DELAY_MS, onSilence, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer = null;
  let segments = [];
  let inFlight = null;
  const flush = async () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
    if (inFlight) return inFlight;
    const transcript = segments.join(" ").trim();
    segments = [];
    if (!transcript) return;
    const current = Promise.resolve().then(() => onSilence(transcript));
    inFlight = current;
    try {
      await current;
    } finally {
      if (inFlight === current) inFlight = null;
    }
  };
  return {
    add(segment) {
      const text = String(segment ?? "").trim();
      if (!text || inFlight) return false;
      segments.push(text);
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => { timer = null; void flush().catch(() => {}); }, delayMs);
      return true;
    },
    flush,
    cancel() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      segments = [];
    },
    isSubmitting: () => inFlight !== null,
  };
}
