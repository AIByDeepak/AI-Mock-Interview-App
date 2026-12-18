import test from "node:test";
import assert from "node:assert/strict";
import { MAX_SOURCE_CHARS, STARTER_SOURCE, parseCodingDraft, serializeCodingDraft } from "./codingDraft.mjs";

test("coding drafts preserve supported languages and source text", () => {
  const saved = serializeCodingDraft("python", "def solve():\n    return 42");
  assert.deepEqual(parseCodingDraft(saved), { language: "python", source: "def solve():\n    return 42" });
});

test("invalid drafts and unsupported languages fall back safely", () => {
  assert.deepEqual(parseCodingDraft("not json"), { language: "javascript", source: STARTER_SOURCE });
  assert.deepEqual(parseCodingDraft('{"language":"unknown","source":"x"}'), { language: "javascript", source: "x" });
});

test("draft source is bounded on save and oversized stored source is rejected", () => {
  const tooLong = "x".repeat(MAX_SOURCE_CHARS + 1);
  assert.equal(JSON.parse(serializeCodingDraft("java", tooLong)).source.length, MAX_SOURCE_CHARS);
  assert.deepEqual(parseCodingDraft(JSON.stringify({ language: "java", source: tooLong })), { language: "java", source: STARTER_SOURCE });
});
