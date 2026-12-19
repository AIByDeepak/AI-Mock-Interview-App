export const MAX_RESUME_EXPORT_CHARS = 30_000;

const SECTION_HEADERS = new Set([
  "SUMMARY", "PROFILE", "EXPERIENCE", "WORK EXPERIENCE", "EMPLOYMENT", "EDUCATION",
  "SKILLS", "TECHNICAL SKILLS", "PROJECTS", "CERTIFICATIONS", "ACHIEVEMENTS", "PUBLICATIONS",
]);

export function sanitizeResumeExportText(value) {
  if (typeof value !== "string") throw new Error("Resume draft must be text.");
  if (value.length > MAX_RESUME_EXPORT_CHARS) throw new Error("Resume draft exceeds the 30000 character export limit.");
  const normalized = value.normalize("NFC").replace(/\r\n?/g, "\n");
  return normalized.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .split("\n").map(line => line.replace(/[ \t]+$/g, "")).join("\n").trim();
}

export function formatResumeLines(value) {
  const text = sanitizeResumeExportText(value);
  const firstContentLine = text.split("\n").findIndex(line => line.trim().length > 0);
  return text.split("\n").map((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return { text: "", kind: "blank" };
    if (index === firstContentLine) return { text: trimmed, kind: "name" };
    if (SECTION_HEADERS.has(trimmed.replace(/:$/, "").toUpperCase())) return { text: trimmed.replace(/:$/, ""), kind: "section" };
    if (/^(?:[-*•]|\u2022)\s+/.test(trimmed)) return { text: trimmed.replace(/^(?:[-*•]|\u2022)\s+/, ""), kind: "bullet" };
    return { text: trimmed, kind: "body" };
  });
}
