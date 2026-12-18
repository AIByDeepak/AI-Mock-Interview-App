export function createVoiceSilenceSubmitter({ delayMs = 1200, onSilence, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer = null;
  let segments = [];
  const flush = async () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
    const transcript = segments.join(" ").trim();
    segments = [];
    if (transcript) await onSilence(transcript);
  };
  return {
    add(segment) {
      const text = String(segment ?? "").trim();
      if (!text) return;
      segments.push(text);
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => { timer = null; void flush(); }, delayMs);
    },
    flush,
    cancel() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      segments = [];
    },
  };
}
