export const CODING_LANGUAGES = Object.freeze(["javascript", "typescript", "java", "python", "sql"]);
export const MAX_SOURCE_CHARS = 20_000;
export const STARTER_SOURCE = `// Write your solution here.\n// Example: implement a function that returns the first non-repeating character.\n\nfunction firstUniqueCharacter(value) {\n  // TODO: implement\n}\n`;

export function parseCodingDraft(serialized) {
  try {
    const draft = JSON.parse(serialized);
    return {
      language: CODING_LANGUAGES.includes(draft?.language) ? draft.language : "javascript",
      source: typeof draft?.source === "string" && draft.source.length <= MAX_SOURCE_CHARS ? draft.source : STARTER_SOURCE,
    };
  } catch {
    return { language: "javascript", source: STARTER_SOURCE };
  }
}

export function serializeCodingDraft(language, source) {
  const safeLanguage = CODING_LANGUAGES.includes(language) ? language : "javascript";
  const safeSource = typeof source === "string" ? source.slice(0, MAX_SOURCE_CHARS) : "";
  return JSON.stringify({ language: safeLanguage, source: safeSource });
}
