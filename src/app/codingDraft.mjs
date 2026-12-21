export const CODING_LANGUAGES = Object.freeze(["javascript", "typescript", "java", "python", "go", "sql", "cpp17", "cpp20"]);
export const EXECUTABLE_CODING_LANGUAGES = Object.freeze(["javascript", "typescript", "java", "python", "go", "cpp17", "cpp20"]);
export const MAX_SOURCE_CHARS = 20_000;
export const MAX_STDIN_CHARS = 4_000;
export const MAX_CODING_OUTPUT_CHARS = 16_000;
export const MAX_CODING_STATUS_CHARS = 80;
export const STARTER_SOURCE = `// Write your solution here.\n// Example: implement a function that returns the first non-repeating character.\n\nfunction firstUniqueCharacter(value) {\n  // TODO: implement\n}\n`;
const STARTER_SOURCES = Object.freeze({
  javascript: STARTER_SOURCE,
  typescript: `// Write your solution here.\nfunction firstUniqueCharacter(value: string): string | undefined {\n  // TODO: implement\n  return undefined;\n}\n`,
  java: `import java.util.*;\n\nclass Solution {\n    public static void main(String[] args) {\n        // TODO: implement your solution\n    }\n}\n`,
  // Judge0's Python 3 language commonly targets Python 3.8, where PEP 604
  // unions (`str | None`) are not valid syntax. Keep the starter portable.
  python: `from typing import Optional\n\ndef first_unique_character(value: str) -> Optional[str]:\n    # TODO: implement\n    return None\n`,
  go: `package main\n\nimport "fmt"\n\nfunc main() {\n    // TODO: implement your solution\n    fmt.Println("ready")\n}\n`,
  sql: `-- Write a read-only practice query here.\nSELECT 1 AS example;\n`,
  cpp17: `#include <iostream>\n#include <string>\n\nint main() {\n    // TODO: implement your solution\n    std::cout << "ready\\n";\n    return 0;\n}\n`,
  cpp20: `#include <iostream>\n#include <string>\n\nint main() {\n    // C++20 solution\n    std::cout << "ready\\n";\n    return 0;\n}\n`,
});

export function starterSourceForLanguage(language) {
  const normalized = language === "cpp" ? "cpp17" : language;
  return STARTER_SOURCES[normalized] ?? STARTER_SOURCE;
}

/** Swap only an untouched starter; preserve any code the candidate has edited. */
export function sourceAfterLanguageChange(currentLanguage, nextLanguage, source) {
  if (source === starterSourceForLanguage(currentLanguage)) return starterSourceForLanguage(nextLanguage);
  return typeof source === "string" ? source : starterSourceForLanguage(nextLanguage);
}

/** Keeps only the latest review/run request active and makes edits/unmount abortable. */
export function createCodingRequestLifecycle(AbortControllerClass = AbortController) {
  let generation = 0;
  let active = null;
  return {
    begin() {
      active?.controller.abort();
      const id = ++generation;
      const controller = new AbortControllerClass();
      active = { id, controller };
      return { id, signal: controller.signal };
    },
    isCurrent(id) { return active?.id === id; },
    hasActive() { return active !== null; },
    finish(id) {
      if (!active || active.id !== id) return false;
      active = null;
      return true;
    },
    invalidate() {
      generation += 1;
      const current = active;
      active = null;
      current?.controller.abort();
      return Boolean(current);
    },
  };
}

export function validateCodingReviewSource(source, exceededLimit = false) {
  if (exceededLimit || typeof source !== "string" || source.length > MAX_SOURCE_CHARS) {
    return `Source code must fit within the ${MAX_SOURCE_CHARS.toLocaleString("en-US")} character limit before review.`;
  }
  if (!source.trim()) return "Add code before requesting a review.";
  return "";
}

/** @param {{language?: string, source?: string, stdin?: string, sourceExceededLimit?: boolean, stdinExceededLimit?: boolean}} [input] */
export function validateCodingExecutionInput({ language, source, stdin, sourceExceededLimit = false, stdinExceededLimit = false } = {}) {
  if (!EXECUTABLE_CODING_LANGUAGES.includes(language)) return "Choose a supported programming language for sandbox execution.";
  const sourceError = validateCodingReviewSource(source, sourceExceededLimit);
  if (sourceError) return sourceError;
  if (stdinExceededLimit || typeof stdin !== "string" || stdin.length > MAX_STDIN_CHARS) {
    return `Standard input must fit within the ${MAX_STDIN_CHARS.toLocaleString("en-US")} character limit.`;
  }
  return "";
}

/** Bounded authenticated configuration probe; does not submit source code to Judge0.
 * @param {typeof fetch} fetchImpl
 * @param {{url?: string, token?: string, signal?: AbortSignal, timeoutMs?: number}} [options]
 */
export async function requestCodingRunnerStatus(fetchImpl, { url, token = "", signal, timeoutMs = 12_000 } = {}) {
  if (typeof fetchImpl !== "function") throw new Error("Sandbox status is unavailable in this browser.");
  const controller = new AbortController();
  const abortFromParent = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", abortFromParent, { once: true });
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
    });
    if (!response.ok) throw new Error(response.status === 401 || response.status === 403
      ? "Sign in again to check sandbox access."
      : `Sandbox status check failed (HTTP ${response.status}).`);
    const status = await response.json();
    if (!status || typeof status !== "object" || typeof status.available !== "boolean") {
      throw new Error("The sandbox returned an invalid status response.");
    }
    return {
      available: status.available,
      languages: Array.isArray(status.languages) ? status.languages.filter((language) => typeof language === "string") : [],
    };
  } catch (error) {
    if (signal?.aborted) throw new DOMException("Sandbox status check was cancelled.", "AbortError");
    if (controller.signal.aborted) throw new Error("Sandbox status check timed out. The backend may be waking up; retry in a moment.");
    throw error instanceof Error ? error : new Error("Sandbox status is unavailable.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abortFromParent);
  }
}

/** Keep sandbox status and the Run control honest for the selected language. */
/** @param {{statusReady?: boolean, available?: boolean, languages?: string[], language?: string, statusError?: string}} [input] */
export function getCodingRunnerState({ statusReady, available, languages, language, statusError = "" } = {}) {
  if (!statusReady) return { kind: "checking", heading: "Checking sandbox availability…", detail: "Execution remains disabled until the backend confirms support." };
  if (statusError) return { kind: "error", heading: "Could not check sandbox availability.", detail: statusError };
  if (!available) return { kind: "unavailable", heading: "Execution is not configured or unavailable.", detail: "The editor, local drafts, and AI review remain available. A service administrator must set JUDGE0_BASE_URL on the backend and JUDGE0_API_KEY when the selected Judge0 deployment requires it, then redeploy. Keep both values server-side; source code is sent only after you select Run." };
  if (language === "sql") return { kind: "unsupported-language", heading: "SQL execution is not enabled.", detail: "The SQL editor remains available, but execution needs a separate isolated SQL backend." };
  if (!EXECUTABLE_CODING_LANGUAGES.includes(language) || !Array.isArray(languages) || !languages.includes(language)) {
    return { kind: "unsupported-language", heading: "This language is not enabled in the remote sandbox.", detail: `The runner did not advertise ${String(language || "selected language")}. Choose a supported language or configure the runner to enable it.` };
  }
  return { kind: "ready", heading: "Remote sandbox enabled for this language.", detail: "Submitted code and input are sent to the configured Judge0 service for isolated execution with network access disabled." };
}

function boundedOutput(value) {
  if (typeof value !== "string") return "";
  if (value.length <= MAX_CODING_OUTPUT_CHARS) return value;
  return `${value.slice(0, MAX_CODING_OUTPUT_CHARS)}\n[output truncated]`;
}

/** Treat runner payload flags as untrusted; success requires a final remote accepted result and exit code 0. */
export function normalizeCodingExecutionResult(payload) {
  if (!payload || typeof payload !== "object") throw new Error("The sandbox returned an invalid result.");
  const exitCode = Number.isInteger(payload.exitCode) ? payload.exitCode : null;
  const executedRemotely = payload.executedRemotely === true;
  const status = typeof payload.status === "string"
    ? payload.status.replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, MAX_CODING_STATUS_CHARS) || "Unknown"
    : "Unknown";
  // Judge0 can finish with Compilation Error, Time Limit Exceeded, etc. Those
  // terminal results intentionally have no exit code; the backend's bounded
  // completion flag distinguishes them from queued or processing submissions.
  const completed = executedRemotely && (payload.completed === true || (payload.completed !== false && exitCode !== null));
  return {
    status,
    stdout: boundedOutput(payload.stdout),
    stderr: boundedOutput(payload.stderr),
    compileOutput: boundedOutput(payload.compileOutput),
    message: boundedOutput(payload.message),
    exitCode,
    completed,
    executedRemotely,
    successful: executedRemotely && completed && exitCode === 0 && status === "Accepted",
  };
}

/** Keep each runner output channel visible; compiler/runtime diagnostics must not be hidden by stdout. */
export function codingExecutionOutputSections(result) {
  if (!result || typeof result !== "object") return [];
  return [
    ["Standard output", result.stdout],
    ["Standard error", result.stderr],
    ["Compiler output", result.compileOutput],
    ["Runner message", result.message],
  ].filter(([, value]) => typeof value === "string" && value.length > 0)
    .map(([label, value]) => ({ label, value }));
}

export function parseCodingDraft(serialized) {
  try {
    const draft = JSON.parse(serialized);
    const language = draft?.language === "cpp" ? "cpp17" : CODING_LANGUAGES.includes(draft?.language) ? draft.language : "javascript";
    return {
      language,
      source: typeof draft?.source === "string" && draft.source.length <= MAX_SOURCE_CHARS ? draft.source : starterSourceForLanguage(language),
    };
  } catch {
    return { language: "javascript", source: STARTER_SOURCE };
  }
}

export function serializeCodingDraft(language, source) {
  const normalizedLanguage = language === "cpp" ? "cpp17" : language;
  const safeLanguage = CODING_LANGUAGES.includes(normalizedLanguage) ? normalizedLanguage : "javascript";
  const safeSource = typeof source === "string" ? source.slice(0, MAX_SOURCE_CHARS) : "";
  return JSON.stringify({ language: safeLanguage, source: safeSource });
}
