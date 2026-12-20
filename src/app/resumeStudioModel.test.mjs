import test from "node:test";
import assert from "node:assert/strict";
import { MAX_JOB_DESCRIPTION_CHARS, MAX_RESUME_UPLOAD_BYTES, canLoadCareerContextConsent, canShareCareerContext, careerContextBlockReason, readDroppedResumeFile, readParsedJobDescription, readResumeAnalysis, validateJobDescriptionUpload, validateResumeUpload } from "./resumeStudioModel.mjs";

test("consent lookup waits for a validated signed-in identity", () => {
  assert.equal(canLoadCareerContextConsent({ token: "cached-token", authRole: "" }), false);
  assert.equal(canLoadCareerContextConsent({ token: "cached-token", authRole: "USER" }), true);
  assert.equal(canLoadCareerContextConsent({ token: "cached-token", authRole: "ROLE_ADMIN" }), true);
  assert.equal(canLoadCareerContextConsent({ token: "", authRole: "USER" }), false);
  assert.equal(canLoadCareerContextConsent({ token: "cached-token", authRole: "untrusted" }), false);
});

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

test("drop import accepts one supported file and clearly rejects zero or multiple files", () => {
  const resume = { name: "candidate.pdf", size: 42 };
  assert.deepEqual(readDroppedResumeFile([resume]), { file: resume, error: "" });
  assert.match(readDroppedResumeFile([]).error, /Drop one PDF/);
  assert.match(readDroppedResumeFile([resume, { name: "other.txt", size: 12 }]).error, /one resume at a time/);
  assert.match(readDroppedResumeFile([{ name: "malware.exe", size: 42 }]).error, /Unsupported/);
});

test("AI sharing requires authentication, loaded consent, active consent, and no pending change", () => {
  const allowed = { token: "jwt", consent: true, consentReady: true, consentBusy: false };
  assert.equal(canShareCareerContext(allowed), true);
  for (const blocked of [
    { ...allowed, token: "" },
    { ...allowed, consent: false },
    { ...allowed, consentReady: false },
    { ...allowed, consentBusy: true },
  ]) assert.equal(canShareCareerContext(blocked), false);
  assert.match(careerContextBlockReason({ ...allowed, consentReady: false }), /still loading/);
  assert.match(careerContextBlockReason({ ...allowed, consentBusy: true }), /finish saving/);
  assert.match(careerContextBlockReason({ ...allowed, consent: false }), /Record consent/);
  assert.match(careerContextBlockReason({ ...allowed, token: "" }), /Sign in/);
});

test("analysis response must contain bounded non-empty text", () => {
  assert.equal(readResumeAnalysis("Evidence-based suggestions"), "Evidence-based suggestions");
  assert.throws(() => readResumeAnalysis("  "), /returned no analysis/);
  assert.throws(() => readResumeAnalysis("x".repeat(20_001)), /20,000 character/);
});

test("job description upload accepts one supported file within the shared upload bound", () => {
  for (const name of ["role.pdf", "role.DOCX", "role.txt"]) assert.equal(validateJobDescriptionUpload({ name, size: 10 }), "");
  assert.match(validateJobDescriptionUpload({ name: "role.rtf", size: 10 }), /Unsupported/);
  assert.match(validateJobDescriptionUpload({ name: "role.txt", size: 0 }), /non-empty/);
  assert.match(validateJobDescriptionUpload({ name: "role.pdf", size: MAX_RESUME_UPLOAD_BYTES + 1 }), /5 MB/);
  assert.match(validateJobDescriptionUpload(null), /Choose/);
});

test("parsed job description is validated and remains editable bounded text", () => {
  const parsed = { filename: "role.pdf", text: "Role requirements" };
  assert.deepEqual(readParsedJobDescription(parsed), parsed);
  assert.deepEqual(readParsedJobDescription({ text: "role" }, "upload.txt"), { filename: "upload.txt", text: "role" });
  assert.throws(() => readParsedJobDescription(null), /invalid response/);
  assert.throws(() => readParsedJobDescription({ text: "  " }), /no job description text/);
  assert.throws(() => readParsedJobDescription({ text: "x".repeat(MAX_JOB_DESCRIPTION_CHARS + 1) }), /20,000 character limit/);
});
