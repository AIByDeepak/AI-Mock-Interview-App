export const CODING_LANGUAGES = Object.freeze(["javascript", "typescript", "java", "python", "go", "sql", "cpp17", "cpp20"]);
export const EXECUTABLE_CODING_LANGUAGES = Object.freeze(["javascript", "typescript", "java", "python", "go", "cpp17", "cpp20"]);
export const MAX_SOURCE_CHARS = 20_000;
export const STARTER_SOURCE = `// Write your solution here.\n// Example: implement a function that returns the first non-repeating character.\n\nfunction firstUniqueCharacter(value) {\n  // TODO: implement\n}\n`;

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
