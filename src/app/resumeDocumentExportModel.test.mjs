import test from "node:test";
import assert from "node:assert/strict";
import { formatResumeLines, MAX_RESUME_EXPORT_CHARS, sanitizeResumeExportText } from "./resumeDocumentExportModel.mjs";

test("sanitizes line endings and non-printing controls without changing resume content", () => {
  assert.equal(sanitizeResumeExportText("  Ada Lovelace\r\nEngineer\u0000\u0007\r\n"), "Ada Lovelace\nEngineer");
  assert.equal(sanitizeResumeExportText("Cafe\u0301"), "Café");
});

test("sanitizes XML-invalid code points for DOCX while preserving valid supplementary Unicode", () => {
  assert.equal(sanitizeResumeExportText("Ada \uFFFE\uFFFF\uD800name\uDC00 🚀"), "Ada    name  🚀");
});

test("formats names, recognized section labels, bullets, body text, and blank paragraphs", () => {
  assert.deepEqual(formatResumeLines("\nAda Lovelace\n\nExperience:\n- Built a compiler\nWorked with a team"), [
    { text: "Ada Lovelace", kind: "name" },
    { text: "", kind: "blank" },
    { text: "Experience", kind: "section" },
    { text: "Built a compiler", kind: "bullet" },
    { text: "Worked with a team", kind: "body" },
  ]);
});

test("rejects invalid or oversized export drafts before document generation", () => {
  assert.throws(() => sanitizeResumeExportText(null), /must be text/);
  assert.throws(() => sanitizeResumeExportText("x".repeat(MAX_RESUME_EXPORT_CHARS + 1)), /30000 character/);
});
