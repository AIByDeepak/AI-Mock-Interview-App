import test from "node:test";
import assert from "node:assert/strict";
import { CODING_LANGUAGES, EXECUTABLE_CODING_LANGUAGES, MAX_SOURCE_CHARS, STARTER_SOURCE, parseCodingDraft, serializeCodingDraft } from "./codingDraft.mjs";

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

test("SQL stays editable without being enabled for remote code execution", () => {
  assert.ok(CODING_LANGUAGES.includes("sql"));
  assert.ok(!EXECUTABLE_CODING_LANGUAGES.includes("sql"));
  assert.deepEqual(parseCodingDraft(serializeCodingDraft("sql", "select 1;")), { language: "sql", source: "select 1;" });
});

test("legacy generic C++ drafts restore as explicit C++17 and both standards are selectable", () => {
  assert.deepEqual(parseCodingDraft('{"language":"cpp","source":"int main(){}"}'), { language: "cpp17", source: "int main(){}" });
  assert.ok(EXECUTABLE_CODING_LANGUAGES.includes("cpp17"));
  assert.ok(EXECUTABLE_CODING_LANGUAGES.includes("cpp20"));
});

test("Go drafts are supported for sandbox execution while SQL remains disabled", () => {
  const go = parseCodingDraft(serializeCodingDraft("go", "package main"));
  assert.equal(go.language, "go");
  assert.equal(go.source, "package main");
  assert.ok(EXECUTABLE_CODING_LANGUAGES.includes("go"));
  assert.ok(!EXECUTABLE_CODING_LANGUAGES.includes("sql"));
});
