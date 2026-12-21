import test from "node:test";
import assert from "node:assert/strict";
import { createVoiceSilenceSubmitter, VOICE_TURN_SILENCE_DELAY_MS } from "./voiceSilenceSubmit.mjs";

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

test("waits through a natural thinking pause and combines the next speech chunk before auto-submit", async () => {
  const timers = fakeTimers();
  const submitted = [];
  const scheduledDelays = [];
  const vad = createVoiceSilenceSubmitter({
    onSilence: async (text) => submitted.push(text),
    setTimer: (callback, delay) => { scheduledDelays.push(delay); return timers.setTimer(callback); },
    clearTimer: timers.clearTimer,
  });

  vad.add("I designed the service");
  assert.equal(scheduledDelays.at(-1), VOICE_TURN_SILENCE_DELAY_MS);
  assert.equal(VOICE_TURN_SILENCE_DELAY_MS, 2500);
  vad.add("and then reduced its latency");
  await timers.fireAll();

  assert.deepEqual(submitted, ["I designed the service and then reduced its latency"]);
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

test("keeps automatic AI turn submission single-flight and ignores late recognition until it settles", async () => {
  let finishFirst;
  let active = 0;
  let maxActive = 0;
  const submitted = [];
  const vad = createVoiceSilenceSubmitter({
    onSilence: async (text) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      submitted.push(text);
      if (text === "first answer") await new Promise((resolve) => { finishFirst = resolve; });
      active -= 1;
    },
  });

  vad.add("first answer");
  const firstTurn = vad.flush();
  await Promise.resolve();
  assert.equal(vad.isSubmitting(), true);
  assert.equal(vad.add("late duplicate"), false);
  const secondFlush = vad.flush();
  await Promise.resolve();
  assert.deepEqual(submitted, ["first answer"]);

  finishFirst();
  await Promise.all([firstTurn, secondFlush]);
  assert.equal(vad.isSubmitting(), false);
  assert.equal(vad.add("next answer after AI turn"), true);
  await vad.flush();
  assert.deepEqual(submitted, ["first answer", "next answer after AI turn"]);
  assert.equal(maxActive, 1);
});

test("cancel clears a queued silence transcript without canceling the active network callback", async () => {
  let finishFirst;
  const submitted = [];
  const vad = createVoiceSilenceSubmitter({
    onSilence: async (text) => {
      submitted.push(text);
      if (text === "active answer") await new Promise((resolve) => { finishFirst = resolve; });
    },
  });
  vad.add("active answer");
  const firstTurn = vad.flush();
  await Promise.resolve();
  vad.add("queued answer");
  vad.cancel();
  finishFirst();
  await firstTurn;
  await vad.flush();
  assert.deepEqual(submitted, ["active answer"]);
});
