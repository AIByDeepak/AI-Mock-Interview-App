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

test("document generation rejects empty and unsupported input without networking", async () => {
  await assert.rejects(createResumeExport("pdf", "  "), /editable resume draft/);
  await assert.rejects(createResumeExport("txt", "draft"), /PDF or DOCX/);
});
