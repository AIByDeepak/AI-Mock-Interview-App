import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_JOB_DESCRIPTION_CHARS, MAX_RESUME_UPLOAD_BYTES, canLoadCareerContextConsent, canShareCareerContext, careerContextBlockReason, createProviderActionReview, providerActionReviewMatches, readDroppedResumeFile, readParsedJobDescription, readResumeAnalysis, readStructuredJobDescriptionAnalysis, readStructuredResumeOptimization, validateJobDescriptionText, validateJobDescriptionUpload, validateResumeUpload } from "./resumeStudioModel.mjs";

const componentSource = readFileSync(new URL("./ResumeStudio.tsx", import.meta.url), "utf8");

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

test("provider confirmation is invalidated when the action-relevant source changes", () => {
  const inputs = { resumeText: "Original resume", draftText: "Draft", jobDescription: "Original target role" };
  const jdReview = createProviderActionReview("jd-analysis", inputs);
  assert.deepEqual(jdReview, { action: "jd-analysis", jobDescription: "Original target role" });
  assert.equal(providerActionReviewMatches(jdReview, { ...inputs, resumeText: "Unrelated resume change" }), true);
  assert.equal(providerActionReviewMatches(jdReview, { ...inputs, jobDescription: "Changed target role" }), false);

  const rewriteReview = createProviderActionReview("rewrite", inputs);
  assert.deepEqual(rewriteReview, { action: "rewrite", resume: "Original resume", jobDescription: "Original target role" });
  assert.equal(providerActionReviewMatches(rewriteReview, inputs), true);
  assert.equal(providerActionReviewMatches(rewriteReview, { ...inputs, resumeText: "Changed resume" }), false);
  assert.equal(providerActionReviewMatches(rewriteReview, { ...inputs, jobDescription: "Changed target role" }), false);
  assert.equal(providerActionReviewMatches(rewriteReview, { ...inputs, resumeText: "", draftText: "Original resume" }), true);
  assert.equal(createProviderActionReview("unknown-action", inputs), null);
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

test("JD analysis rejects empty or oversized live text before a request is sent", () => {
  assert.match(validateJobDescriptionText("  "), /Add a target job description/);
  assert.equal(validateJobDescriptionText("  Backend Engineer  "), "");
  assert.match(validateJobDescriptionText("x".repeat(MAX_JOB_DESCRIPTION_CHARS + 1)), /20,000 character limit/);
});

test("resume and JD actions require a separate per-request provider confirmation", () => {
  assert.match(componentSource, /onClick=\{\(\) => requestProviderAction\("jd-analysis"\)\}/);
  assert.match(componentSource, /onClick=\{\(\) => requestProviderAction\("resume-analysis"\)\}/);
  assert.match(componentSource, /onClick=\{\(\) => requestProviderAction\("rewrite"\)\}/);
  assert.match(componentSource, /function requestProviderAction\(action: ProviderAction\)[\s\S]*?createProviderActionReview\(action, \{ resumeText, draftText, jobDescription \}\)/);
  assert.match(componentSource, /function confirmProviderAction\(\)[\s\S]*?pending\.token !== token \|\| !providerActionReviewMatches\(pending\.review,[\s\S]*?if \(pending\.action === "jd-analysis"\) void analyzeJobDescription\(\);[\s\S]*?else if \(pending\.action === "resume-analysis"\) void optimizeResume\(\);[\s\S]*?else void rewriteResume\(\);/);
  assert.match(componentSource, /onClick=\{cancelProviderAction\}/);
  assert.match(componentSource, /disabled=\{!token \|\| !canAnalyzeWithContext \|\| !providerConfirmationCurrent\}/);
  assert.match(componentSource, /The account or text changed after this review/);
  assert.match(componentSource, /Provider usage may be metered and could incur charges/);
  assert.match(componentSource, /Your separate versioned career-context consent remains required/);
  assert.match(componentSource, /Retry with provider \(confirmation required\)/);
  assert.match(componentSource, /Apply only suggestions supported by the source/);
});


test("structured JD analysis validates bounded lists and preserves plain-text fallback", () => {
  const structured = readStructuredJobDescriptionAnalysis({
    analysis: "structured report", role: "Backend Engineer", seniority: "Senior",
    requiredSkills: ["Java", 4, "PostgreSQL"], preferredSkills: ["Kubernetes"],
    responsibilities: ["Build APIs"], atsKeywords: ["distributed systems"], uncertainties: ["Salary not stated"],
  });
  assert.equal(structured.structured, true);
  assert.equal(structured.role, "Backend Engineer");
  assert.deepEqual(structured.requiredSkills, ["Java", "PostgreSQL"]);
  assert.deepEqual(structured.uncertainties, ["Salary not stated"]);
  const cleaned = readStructuredJobDescriptionAnalysis({
    analysis: "report", role: "   ", seniority: "  Senior  ",
    requiredSkills: ["  Java  ", " \n ", 9], preferredSkills: [], responsibilities: [], atsKeywords: [], uncertainties: [],
  });
  assert.equal(cleaned.role, "Not specified");
  assert.equal(cleaned.seniority, "Senior");
  assert.deepEqual(cleaned.requiredSkills, ["Java"]);
  const legacy = readStructuredJobDescriptionAnalysis({ analysis: "Legacy analysis text" });
  assert.equal(legacy.structured, false);
  assert.equal(legacy.analysis, "Legacy analysis text");
  assert.deepEqual(legacy.requiredSkills, []);
});


test("structured resume optimization is bounded and keeps legacy analysis fallback", () => {
  const value = readStructuredResumeOptimization({
    analysis: "structured", evidenceMatches: ["Java APIs"], gaps: ["No PostgreSQL evidence"],
    uncertainties: ["Seniority unstated"], rewriteSuggestions: ["Built Java APIs"],
  });
  assert.equal(value.structured, true);
  assert.deepEqual(value.evidenceMatches, ["Java APIs"]);
  assert.deepEqual(value.gaps, ["No PostgreSQL evidence"]);
  assert.deepEqual(readStructuredResumeOptimization({ analysis: "report", evidenceMatches: [" Evidence ", "  ", 7], gaps: [], uncertainties: [], rewriteSuggestions: [] }).evidenceMatches, ["Evidence"]);
  const legacy = readStructuredResumeOptimization({ analysis: "Legacy plain report" });
  assert.equal(legacy.structured, false);
  assert.equal(legacy.analysis, "Legacy plain report");
  assert.deepEqual(legacy.rewriteSuggestions, []);
});
