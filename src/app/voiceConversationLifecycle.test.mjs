import test from "node:test";
import assert from "node:assert/strict";
import { createHandsFreeOpeningGate, createRecognitionRestartController, createSpeechOutputController, createVoiceTurnLifecycle } from "./voiceLifecycle.mjs";
import { createVoiceSilenceSubmitter } from "./voiceSilenceSubmit.mjs";

function deterministicTimers() {
  let nextId = 0;
  const callbacks = new Map();
  return {
    setTimer(callback) { const id = ++nextId; callbacks.set(id, callback); return id; },
    clearTimer(id) { callbacks.delete(id); },
    async fireNext() {
      const entry = callbacks.entries().next().value;
      assert.ok(entry, "expected a scheduled timer");
      const [id, callback] = entry;
      callbacks.delete(id);
      await callback();
    },
    get size() { return callbacks.size; },
  };
}

test("hands-free waits for opening and follow-up speech, then submits candidate silence once", async () => {
  const timers = deterministicTimers();
  const utterances = [];
  const recognitionStarts = [];
  const submitted = [];
  const gate = createHandsFreeOpeningGate();
  const turnLifecycle = createVoiceTurnLifecycle();
  const restart = createRecognitionRestartController(timers.setTimer, timers.clearTimer);
  const speech = createSpeechOutputController({
    speechSynthesis: { speak(utterance) { utterances.push(utterance); }, cancel() {} },
    createUtterance: (text) => ({ text }),
  });
  const listenAfterSpeech = (utterance) => speech.waitForCurrent().then(() => {
    restart.schedule(() => true, () => recognitionStarts.push(`after:${utterance}`));
  });
  let aiTurnPromise = Promise.resolve();
  const silence = createVoiceSilenceSubmitter({
    onSilence: async (transcript) => {
      submitted.push(transcript);
      const turnId = beginTurn();
      assert.equal(turnLifecycle.isCurrent(turnId), true);
      aiTurnPromise = speech.speak("Tell me what you learned.", { onStart: () => recognitionStarts.push("ai-speaking") });
      await aiTurnPromise;
      listenAfterSpeech("follow-up");
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  });
  function beginTurn() {
    restart.cancel();
    return turnLifecycle.begin();
  }

  assert.equal(gate.start({ canSpeak: true, reply: "Tell me about your experience." }), "ready");
  const opening = speech.speak("Tell me about your experience.", { onStart: () => recognitionStarts.push("opening-speaking") });
  listenAfterSpeech("opening");
  assert.equal(recognitionStarts.includes("after:opening"), false, "recognition is closed during the opening question");
  utterances[0].onstart();
  assert.deepEqual(recognitionStarts, ["opening-speaking"]);
  utterances[0].onend();
  await opening;
  await timers.fireNext();
  assert.deepEqual(recognitionStarts, ["opening-speaking", "after:opening"]);

  silence.add("I learned to validate assumptions.");
  assert.equal(timers.size, 1);
  await timers.fireNext();
  await Promise.resolve();
  assert.deepEqual(submitted, ["I learned to validate assumptions."]);
  assert.equal(recognitionStarts.includes("after:follow-up"), false, "recognition stays closed while the AI follow-up is pending");
  utterances[1].onstart();
  assert.equal(recognitionStarts.at(-1), "ai-speaking");
  utterances[1].onend();
  await aiTurnPromise;
  await Promise.resolve();
  assert.equal(timers.size, 1);
  await timers.fireNext();
  assert.deepEqual(recognitionStarts, ["opening-speaking", "after:opening", "ai-speaking", "after:follow-up"]);
  assert.deepEqual(submitted, ["I learned to validate assumptions."], "one silence window submits one answer");
});
