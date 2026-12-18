import test from "node:test";
import assert from "node:assert/strict";
import { createVoiceSilenceSubmitter } from "./voiceSilenceSubmit.mjs";

function fakeTimers() {
  let next = 0;
  const callbacks = new Map();
  return {
    setTimer(callback) { const id = ++next; callbacks.set(id, callback); return id; },
    clearTimer(id) { callbacks.delete(id); },
    async fireAll() { const pending = [...callbacks.values()]; callbacks.clear(); for (const callback of pending) await callback(); },
  };
}

test("submits the combined final transcript once after the latest speech silence", async () => {
  const timers = fakeTimers();
  const submitted = [];
  const vad = createVoiceSilenceSubmitter({ delayMs: 1000, onSilence: async (text) => submitted.push(text), setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  vad.add("I designed the service");
  vad.add("and measured its latency.");
  await timers.fireAll();
  assert.deepEqual(submitted, ["I designed the service and measured its latency."]);
});

test("manual cancel clears pending VAD transcript and never submits it", async () => {
  const timers = fakeTimers();
  const submitted = [];
  const vad = createVoiceSilenceSubmitter({ onSilence: async (text) => submitted.push(text), setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  vad.add("candidate answer");
  vad.cancel();
  await timers.fireAll();
  assert.deepEqual(submitted, []);
});

test("explicit flush consumes the pending transcript once and clears its silence timer", async () => {
  const timers = fakeTimers();
  const submitted = [];
  const vad = createVoiceSilenceSubmitter({ onSilence: async (text) => submitted.push(text), setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  vad.add("one final answer");
  await vad.flush();
  await timers.fireAll();
  await vad.flush();
  assert.deepEqual(submitted, ["one final answer"]);
});
