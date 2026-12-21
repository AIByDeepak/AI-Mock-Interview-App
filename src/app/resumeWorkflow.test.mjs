import test from "node:test";
import assert from "node:assert/strict";
import { canOptimizeResume } from "./resumeWorkflow.mjs";

test("a structured ATS draft can be tailored to a job without an imported source resume", () => {
  assert.equal(canOptimizeResume({
    resumeText: "",
    draftText: "ADA LOVELACE\nEXPERIENCE\nBuilt a data platform",
    jobDescription: "Seeking a data engineer with SQL experience",
    canAnalyzeWithContext: true,
  }), true);
});

test("resume tailoring requires resume evidence, a target job, and consent readiness", () => {
  const base = { resumeText: "Resume evidence", draftText: "", jobDescription: "Target role", canAnalyzeWithContext: true };
  assert.equal(canOptimizeResume(base), true);
  assert.equal(canOptimizeResume({ ...base, resumeText: "", draftText: "  " }), false);
  assert.equal(canOptimizeResume({ ...base, jobDescription: " " }), false);
  assert.equal(canOptimizeResume({ ...base, canAnalyzeWithContext: false }), false);
});
