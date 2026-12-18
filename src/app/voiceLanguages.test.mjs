import test from "node:test";
import assert from "node:assert/strict";
import { localeForVoiceLanguage, VOICE_LANGUAGE_OPTIONS } from "./voiceLanguages.mjs";

test("English, Hindi and Hinglish resolve to supported Web Speech locale tags", () => {
  assert.deepEqual(VOICE_LANGUAGE_OPTIONS.map(({ locale }) => locale), ["en-US", "hi-IN", "en-IN"]);
  assert.equal(localeForVoiceLanguage("en-US"), "en-US");
  assert.equal(localeForVoiceLanguage("hi-IN"), "hi-IN");
  assert.equal(localeForVoiceLanguage("en-IN"), "en-IN");
});

test("unknown saved locale safely falls back to English", () => {
  assert.equal(localeForVoiceLanguage("xx-XX"), "en-US");
});
