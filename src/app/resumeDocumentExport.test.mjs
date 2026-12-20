import test from "node:test";
import assert from "node:assert/strict";
import { createResumeExport } from "./resumeDocumentExport.mjs";

test("generates a PDF Blob locally from the edited draft", async () => {
  const file = await createResumeExport("pdf", "Ada Lovelace\n\nEXPERIENCE\n- Built an analytical engine");
  const bytes = new Uint8Array(await file.arrayBuffer());
  assert.equal(file.type, "application/pdf");
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
});

test("generates an editable DOCX Blob locally from the edited draft", async () => {
  const file = await createResumeExport("docx", "Ada Lovelace\n\nEXPERIENCE\n- Built an analytical engine");
  const bytes = new Uint8Array(await file.arrayBuffer());
  assert.equal(file.type, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
});

test("one-page ATS PDF export fits a short draft on exactly one page", async () => {
  const blob = await createResumeExport("pdf", "Ada Lovelace\nSoftware Engineer\nada@example.com\n\nSummary:\nSystems engineer.\n\nSkills:\nJava, SQL", { onePage: true });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const pdf = new TextDecoder().decode(bytes);
  assert.equal((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length, 1);
});

test("one-page ATS PDF export rejects drafts that cannot fit legibly", async () => {
  await assert.rejects(createResumeExport("pdf", `Ada Lovelace\n\nExperience:\n${"long experience statement ".repeat(900)}`, { onePage: true }), /too long for a readable one-page PDF/);
});

test("document generation rejects empty and unsupported input without networking", async () => {
  await assert.rejects(createResumeExport("pdf", "  "), /editable resume draft/);
  await assert.rejects(createResumeExport("txt", "draft"), /PDF or DOCX/);
});
