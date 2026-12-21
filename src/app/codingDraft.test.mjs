import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codingExecutionOutputSections, CODING_LANGUAGES, createCodingRequestLifecycle, EXECUTABLE_CODING_LANGUAGES, getCodingRunnerState, MAX_CODING_OUTPUT_CHARS, MAX_SOURCE_CHARS, MAX_STDIN_CHARS, STARTER_SOURCE, normalizeCodingExecutionResult, parseCodingDraft, requestCodingRunnerStatus, serializeCodingDraft, sourceAfterLanguageChange, starterSourceForLanguage, validateCodingExecutionInput, validateCodingReviewSource } from "./codingDraft.mjs";

const componentSource = readFileSync(new URL("./CodingStudio.tsx", import.meta.url), "utf8");

test("coding request lifecycle aborts superseded requests and ignores stale completion", () => {
  const requests = createCodingRequestLifecycle();
  const review = requests.begin();
  assert.equal(requests.isCurrent(review.id), true);
  const run = requests.begin();
  assert.equal(review.signal.aborted, true);
  assert.equal(requests.isCurrent(review.id), false);
  assert.equal(requests.finish(review.id), false, "stale completion cannot finish the current request");
  assert.equal(requests.isCurrent(run.id), true);
  assert.equal(requests.finish(run.id), true);
  assert.equal(requests.hasActive(), false);
  assert.equal(run.signal.aborted, false);
});

test("coding request lifecycle invalidation aborts pending work for edits, reset, token change, and unmount", () => {
  for (const reason of ["edit", "reset", "token change", "unmount"]) {
    const requests = createCodingRequestLifecycle();
    const request = requests.begin();
    assert.equal(requests.invalidate(), true, reason);
    assert.equal(request.signal.aborted, true, reason);
    assert.equal(requests.isCurrent(request.id), false, reason);
    assert.equal(requests.finish(request.id), false, reason);
    assert.equal(requests.invalidate(), false, `repeated ${reason} cleanup is harmless`);
  }
});

test("editing code or stdin clears an error from the previous draft before showing new save errors", () => {
  assert.match(componentSource, /function updateSource\(value: string\) \{\s*cancelPendingRun\(\);\s*setError\(""\);/);
  assert.match(componentSource, /function updateStdin\(value: string\) \{\s*cancelPendingRun\(\);\s*setError\(""\);/);
  assert.match(componentSource, /if \(!writeCodingDraft\(window\.localStorage, token, serializeCodingDraft\(language, next\)\)\) setError\(/);
});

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
  assert.deepEqual(parseCodingDraft(JSON.stringify({ language: "java", source: tooLong })), { language: "java", source: starterSourceForLanguage("java") });
});

test("SQL remains a supported editor draft but is not executable through Judge0", () => {
  assert.ok(CODING_LANGUAGES.includes("sql"));
  assert.equal(EXECUTABLE_CODING_LANGUAGES.includes("sql"), false);
  assert.deepEqual(parseCodingDraft(serializeCodingDraft("sql", "select 1;")), { language: "sql", source: "select 1;" });
  assert.match(validateCodingExecutionInput({ language: "sql", source: "select 1;", stdin: "" }), /supported programming language/);
});

test("legacy generic C++ drafts restore as explicit C++17 and both standards are selectable", () => {
  assert.deepEqual(parseCodingDraft('{"language":"cpp","source":"int main(){}"}'), { language: "cpp17", source: "int main(){}" });
  assert.ok(EXECUTABLE_CODING_LANGUAGES.includes("cpp17"));
  assert.ok(EXECUTABLE_CODING_LANGUAGES.includes("cpp20"));
});

test("each supported language restores an appropriate untouched starter", () => {
  assert.match(starterSourceForLanguage("cpp17"), /#include <iostream>[\s\S]*int main\(\)/);
  assert.match(starterSourceForLanguage("cpp20"), /C\+\+20 solution/);
  assert.match(starterSourceForLanguage("python"), /from typing import Optional[\s\S]*def first_unique_character\(value: str\) -> Optional\[str\]/);
  assert.doesNotMatch(starterSourceForLanguage("python"), /\b(?:str|None)\s*\|\s*(?:str|None)\b/, "starter should parse on Python 3.8 as well as newer runtimes");
  assert.match(starterSourceForLanguage("java"), /class Solution/);
  assert.match(starterSourceForLanguage("go"), /package main/);
  assert.match(starterSourceForLanguage("sql"), /SELECT 1 AS example/);
  assert.match(parseCodingDraft('{"language":"cpp20"}').source, /C\+\+20 solution/);
});

test("language changes replace only the untouched starter and preserve edited code", () => {
  assert.match(sourceAfterLanguageChange("javascript", "cpp17", STARTER_SOURCE), /#include <iostream>/);
  assert.match(sourceAfterLanguageChange("cpp17", "cpp20", starterSourceForLanguage("cpp17")), /C\+\+20 solution/);
  const edited = "function solve() { return 7; }";
  assert.equal(sourceAfterLanguageChange("javascript", "cpp17", edited), edited);
});

test("Go is executable while SQL remains an editor-only language until an isolated runner exists", () => {
  const go = parseCodingDraft(serializeCodingDraft("go", "package main"));
  assert.equal(go.language, "go");
  assert.equal(go.source, "package main");
  assert.ok(EXECUTABLE_CODING_LANGUAGES.includes("go"));
  assert.equal(CODING_LANGUAGES.includes("sql"), true);
  assert.equal(EXECUTABLE_CODING_LANGUAGES.includes("sql"), false);
  assert.match(validateCodingExecutionInput({ language: "sql", source: "select 1", stdin: "" }), /supported programming language/);
  const sqlState = getCodingRunnerState({ statusReady: true, available: true, languages: ["python", "cpp17"], language: "sql" });
  assert.equal(sqlState.kind, "unsupported-language");
  assert.match(sqlState.detail, /separate isolated SQL backend/);
  assert.match(componentSource, /SQL \(editor only\)/);
});

test("runner status is language-specific and never claims unavailable execution is ready", () => {
  assert.equal(getCodingRunnerState({ statusReady: false }).kind, "checking");
  assert.equal(getCodingRunnerState({ statusReady: true, statusError: "Backend did not respond." }).kind, "error");
  const unavailable = getCodingRunnerState({ statusReady: true, available: false, languages: [], language: "cpp17" });
  assert.equal(unavailable.kind, "unavailable");
  assert.match(unavailable.detail, /JUDGE0_BASE_URL/);
  assert.match(unavailable.detail, /JUDGE0_API_KEY/);
  assert.match(unavailable.detail, /server-side/);
  assert.match(unavailable.detail, /source code is sent only after you select Run/);
  const missingLanguage = getCodingRunnerState({ statusReady: true, available: true, languages: ["python", "cpp20"], language: "cpp17" });
  assert.equal(missingLanguage.kind, "unsupported-language");
  assert.match(missingLanguage.detail, /cpp17/);
  assert.equal(getCodingRunnerState({ statusReady: true, available: true, languages: [], language: "java" }).kind, "unsupported-language");
  assert.equal(getCodingRunnerState({ statusReady: true, available: true, languages: ["cpp17"], language: "cpp17" }).kind, "ready");
});

test("runner status request is authenticated, bounded, and normalizes advertised languages", async () => {
  let request;
  const status = await requestCodingRunnerStatus(async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ available: true, languages: ["python", 9, "cpp17"] }) };
  }, { url: "/api/coding/execution/status", token: "test-token", timeoutMs: 500 });
  assert.equal(request.url, "/api/coding/execution/status");
  assert.equal(request.options.headers.Authorization, "Bearer test-token");
  assert.equal(request.options.cache, "no-store");
  assert.deepEqual(status, { available: true, languages: ["python", "cpp17"] });
});

test("runner status timeout aborts the request and returns actionable retry guidance", async () => {
  await assert.rejects(() => requestCodingRunnerStatus((_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
  }), { url: "/api/coding/execution/status", timeoutMs: 5 }), /timed out.*retry in a moment/i);
});

test("runner status preserves caller cancellation and reports invalid or failed responses", async () => {
  const controller = new AbortController();
  const pending = requestCodingRunnerStatus((_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
  }), { url: "/api/coding/execution/status", signal: controller.signal, timeoutMs: 500 });
  controller.abort();
  await assert.rejects(() => pending, (error) => error.name === "AbortError");
  await assert.rejects(() => requestCodingRunnerStatus(async () => ({ ok: true, json: async () => ({ languages: [] }) }), { url: "/status" }), /invalid status response/);
  await assert.rejects(() => requestCodingRunnerStatus(async () => ({ ok: false, status: 503 }), { url: "/status" }), /HTTP 503/);
});

test("execution preflight rejects unsupported, empty, or oversized content", () => {
  assert.match(validateCodingExecutionInput({ language: "python", source: " ", stdin: "" }), /Add code/);
  assert.match(validateCodingExecutionInput({ language: "rust", source: "fn main() {}", stdin: "" }), /supported programming language/);
  assert.match(validateCodingExecutionInput({ language: "python", source: "x".repeat(MAX_SOURCE_CHARS + 1), stdin: "" }), /20,000 character limit/);
  assert.match(validateCodingExecutionInput({ language: "python", source: "print(1)", stdin: "x".repeat(MAX_STDIN_CHARS + 1) }), /4,000 character limit/);
});

test("preflight blocks clipped pastes until the user edits them back within limits", () => {
  assert.match(validateCodingReviewSource("x".repeat(MAX_SOURCE_CHARS), true), /20,000 character limit/);
  assert.match(validateCodingExecutionInput({ language: "cpp20", source: "int main(){}", stdin: "", sourceExceededLimit: true }), /20,000 character limit/);
  assert.match(validateCodingExecutionInput({ language: "cpp20", source: "int main(){}", stdin: "", stdinExceededLimit: true }), /4,000 character limit/);
  assert.equal(validateCodingExecutionInput({ language: "cpp20", source: "int main(){}", stdin: "" }), "");
});

test("valid source and standard input at their exact limits remain submittable", () => {
  assert.equal(validateCodingExecutionInput({
    language: "python", source: "x".repeat(MAX_SOURCE_CHARS), stdin: "i".repeat(MAX_STDIN_CHARS),
  }), "");
});

test("runner response normalization bounds output and never trusts inconsistent success flags", () => {
  const oversized = "x".repeat(MAX_CODING_OUTPUT_CHARS + 100);
  const result = normalizeCodingExecutionResult({
    status: "Accepted\u0000\n",
    stdout: oversized,
    stderr: "error",
    compileOutput: 17,
    exitCode: 0,
    completed: false,
    successful: false,
    executedRemotely: true,
  });
  assert.equal(result.status, "Accepted");
  assert.equal(result.stdout.length, MAX_CODING_OUTPUT_CHARS + "\n[output truncated]".length);
  assert.equal(result.stderr, "error");
  assert.equal(result.compileOutput, "");
  assert.equal(result.completed, false, "a contradictory queued state is not changed into a finished run by exit code alone");
  assert.equal(result.successful, false, "a non-final runner state cannot be considered successful");
  assert.equal(result.executedRemotely, true);

  const fakeSuccess = normalizeCodingExecutionResult({
    status: "Accepted", exitCode: 0, completed: true, successful: true, executedRemotely: false,
  });
  assert.equal(fakeSuccess.successful, false);
  assert.equal(normalizeCodingExecutionResult({ status: "Accepted", exitCode: 1, executedRemotely: true }).successful, false);
});

test("execution result keeps stdout, stderr, compiler output, and runner messages separately visible", () => {
  const sections = codingExecutionOutputSections({
    stdout: "partial output", stderr: "runtime warning", compileOutput: "compiler diagnostic", message: "time limit",
  });
  assert.deepEqual(sections, [
    { label: "Standard output", value: "partial output" },
    { label: "Standard error", value: "runtime warning" },
    { label: "Compiler output", value: "compiler diagnostic" },
    { label: "Runner message", value: "time limit" },
  ]);
  assert.deepEqual(codingExecutionOutputSections({ stdout: "", stderr: "", compileOutput: "", message: "" }), []);
  assert.deepEqual(codingExecutionOutputSections(null), []);
});

test("runner response normalization rejects invalid payloads and caps status text", () => {
  assert.throws(() => normalizeCodingExecutionResult(null), /invalid result/);
  const result = normalizeCodingExecutionResult({ status: "s".repeat(1000), exitCode: null, executedRemotely: true });
  assert.equal(result.status.length, 80);
  assert.equal(result.completed, false);
  assert.equal(result.successful, false);
});

test("terminal compiler and time-limit results are complete even without an exit code", () => {
  for (const status of ["Compilation Error", "Time Limit Exceeded", "Runtime Error"]) {
    const result = normalizeCodingExecutionResult({ status, exitCode: null, completed: true, executedRemotely: true });
    assert.equal(result.completed, true, status);
    assert.equal(result.successful, false, status);
  }
  const queued = normalizeCodingExecutionResult({ status: "In Queue", exitCode: null, completed: false, executedRemotely: true });
  assert.equal(queued.completed, false);
});
