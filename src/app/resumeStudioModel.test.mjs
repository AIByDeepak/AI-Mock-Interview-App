import test from "node:test";
import assert from "node:assert/strict";
import { fetchResumeExport, MAX_RESUME_UPLOAD_BYTES, validateResumeUpload } from "./resumeStudioModel.mjs";

test("resume upload validation accepts supported non-empty files within the limit", () => {
  for (const name of ["resume.pdf", "resume.DOCX", "resume.txt"]) {
    assert.equal(validateResumeUpload({ name, size: 12 }), "");
  }
  assert.equal(validateResumeUpload({ name: "resume.txt", size: MAX_RESUME_UPLOAD_BYTES }), "");
});

test("resume upload validation rejects unsupported, empty, and oversized files", () => {
  assert.match(validateResumeUpload({ name: "resume.rtf", size: 12 }), /Unsupported/);
  assert.match(validateResumeUpload({ name: "resume.pdf", size: 0 }), /non-empty/);
  assert.match(validateResumeUpload({ name: "resume.docx", size: MAX_RESUME_UPLOAD_BYTES + 1 }), /5 MB/);
  assert.match(validateResumeUpload(null), /Choose/);
});

test("export posts the edited draft with authentication and returns the real file blob", async () => {
  let request;
  const expected = new Blob(["pdf bytes"], { type: "application/pdf" });
  const result = await fetchResumeExport({
    apiBase: "https://api.example.test",
    accessToken: "user-token",
    format: "pdf",
    draft: "Edited resume draft",
    fetchImpl: async (url, options) => {
      request = { url, ...options };
      return { ok: true, blob: async () => expected };
    },
  });
  assert.equal(request.url, "https://api.example.test/api/resume/export/pdf");
  assert.equal(request.method, "POST");
  assert.equal(request.headers.Authorization, "Bearer user-token");
  assert.deepEqual(JSON.parse(request.body), { resume: "Edited resume draft" });
  assert.equal(result.blob, expected);
  assert.equal(result.filename, "resume.pdf");
});

test("export rejects empty drafts, unsupported formats, server errors, and empty files", async () => {
  await assert.rejects(fetchResumeExport({ apiBase: "", accessToken: "", format: "txt", draft: "draft", fetchImpl: async () => { throw new Error("unexpected fetch"); } }), /PDF or DOCX/);
  await assert.rejects(fetchResumeExport({ apiBase: "", accessToken: "", format: "pdf", draft: "  ", fetchImpl: async () => { throw new Error("unexpected fetch"); } }), /editable resume draft/);
  await assert.rejects(fetchResumeExport({ apiBase: "", accessToken: "", format: "docx", draft: "draft", fetchImpl: async () => ({ ok: false, status: 503, text: async () => "Export service unavailable" }) }), /Export service unavailable/);
  await assert.rejects(fetchResumeExport({ apiBase: "", accessToken: "", format: "pdf", draft: "draft", fetchImpl: async () => ({ ok: true, blob: async () => new Blob([]) }) }), /empty file/);
});
