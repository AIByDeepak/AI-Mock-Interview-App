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

test("standard PDF export paginates a single long wrapped paragraph without dropping its ending", async () => {
  const body = `Ada Lovelace\n\nEXPERIENCE\nSTART_MARKER ${"systems design and implementation experience ".repeat(500)} END_MARKER`;
  const blob = await createResumeExport("pdf", body);
  const pdf = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
  const pageCount = (pdf.match(/\/Type\s*\/Page\b/g) ?? []).length;
  assert.ok(pageCount > 1, `expected more than one page, got ${pageCount}`);
  assert.match(pdf, /START_MARKER/);
  assert.match(pdf, /END_MARKER/);
});

test("one-page ATS PDF export fits a short draft on exactly one page", async () => {
  const blob = await createResumeExport("pdf", "Ada Lovelace\nSoftware Engineer\nada@example.com\n\nSummary:\nSystems engineer.\n\nSkills:\nJava, SQL", { onePage: true });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const pdf = new TextDecoder().decode(bytes);
  assert.equal((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length, 1);
});

test("exports the latest edited draft text rather than an older source string", async () => {
  const blob = await createResumeExport("pdf", "Ada Lovelace\n\nEXPERIENCE\nEDITED_MARKER: updated project details");
  const pdf = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
  assert.match(pdf, /EDITED_MARKER/);
  assert.match(pdf, /updated project details/);
});

test("one-page ATS PDF export rejects drafts that cannot fit legibly", async () => {
  await assert.rejects(createResumeExport("pdf", `Ada Lovelace\n\nExperience:\n${"long experience statement ".repeat(900)}`, { onePage: true }), /too long for a readable one-page PDF/);
});

test("one-page ATS export rejects content that fits only by shrinking body text below 8pt", async () => {
  const draft = `Ada Lovelace\n\nEXPERIENCE\n${"Built reliable systems and collaborated across teams. ".repeat(200)}`;
  await assert.rejects(createResumeExport("pdf", draft, { onePage: true }), /too long for a readable one-page PDF/);
});

test("document generation rejects empty and unsupported input without networking", async () => {
  await assert.rejects(createResumeExport("pdf", "  "), /editable resume draft/);
  await assert.rejects(createResumeExport("txt", "draft"), /PDF or DOCX/);
  await assert.rejects(createResumeExport("txt", ""), /PDF or DOCX/);
});

test("null optional export settings use the standard PDF layout", async () => {
  const blob = await createResumeExport("pdf", "Ada Lovelace\nSoftware Engineer", null);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(blob.type, "application/pdf");
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
});
