export const CODING_LANGUAGES = Object.freeze(["javascript", "typescript", "java", "python", "go", "sql", "cpp17", "cpp20"]);
export const EXECUTABLE_CODING_LANGUAGES = Object.freeze(["javascript", "typescript", "java", "python", "go", "cpp17", "cpp20"]);
export const MAX_SOURCE_CHARS = 20_000;
export const MAX_STDIN_CHARS = 4_000;
export const MAX_CODING_OUTPUT_CHARS = 16_000;
export const MAX_CODING_STATUS_CHARS = 80;
export const STARTER_SOURCE = `// Write your solution here.\n// Example: implement a function that returns the first non-repeating character.\n\nfunction firstUniqueCharacter(value) {\n  // TODO: implement\n}\n`;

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
  if (!EXECUTABLE_CODING_LANGUAGES.includes(language)) return "SQL stays editable here. SQL execution requires a separately isolated database sandbox.";
  const sourceError = validateCodingReviewSource(source, sourceExceededLimit);
  if (sourceError) return sourceError;
  if (stdinExceededLimit || typeof stdin !== "string" || stdin.length > MAX_STDIN_CHARS) {
    return `Standard input must fit within the ${MAX_STDIN_CHARS.toLocaleString("en-US")} character limit.`;
  }
  return "";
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
  const completed = exitCode !== null;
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

export function parseCodingDraft(serialized) {
  try {
    const draft = JSON.parse(serialized);
    return {
      language: draft?.language === "cpp" ? "cpp17" : CODING_LANGUAGES.includes(draft?.language) ? draft.language : "javascript",
      source: typeof draft?.source === "string" && draft.source.length <= MAX_SOURCE_CHARS ? draft.source : STARTER_SOURCE,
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
