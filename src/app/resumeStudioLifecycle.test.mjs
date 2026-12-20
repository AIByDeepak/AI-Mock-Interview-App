import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./ResumeStudio.tsx", import.meta.url), "utf8");

test("resume parsing and both analysis requests pass abort signals to fetch", () => {
  const fetchCalls = source.match(/await fetch\(/g) ?? [];
  const abortSignals = source.match(/signal: controller\.signal/g) ?? [];
  assert.equal(fetchCalls.length, 4, "expected resume/JD parse, JD analysis, and resume analysis fetches");
  assert.equal(abortSignals.length, fetchCalls.length, "parse, JD analysis, and resume analysis should all be abortable");
});

test("token changes and unmount invalidate stale results and abort each pending request", () => {
  const cleanup = source.match(/return \(\) => \{([\s\S]*?)\n    \};\n  \}, \[token\]\);/);
  assert.ok(cleanup, "token-scoped cleanup is required");
  for (const gate of ["importGate", "jobDescriptionImportRequestGate", "analysisGate", "jobDescriptionGate"]) {
    assert.match(cleanup[1], new RegExp(`${gate}\\.invalidate\\(\\)`));
  }
  for (const controller of ["importAbort", "jobDescriptionImportController", "analysisAbort", "jobDescriptionAbort"]) {
    assert.match(cleanup[1], new RegExp(`${controller}\\.current\\?\\.abort\\(\\)`));
  }
});

test("job description parse is an authenticated import, separate from consented AI analysis", () => {
  assert.match(source, /\/api\/job-description\/parse/);
  assert.match(source, /Authorization: `Bearer \$\{token\}`/);
  assert.match(source, /\/api\/job-description\/analyze/);
  assert.match(source, /careerContextBlockReason\(contextPermission\)/);
  assert.match(source, /Review or edit the extracted text\. It is not sent to AI until you consent and request analysis\./);
  assert.match(source, /accept="\.pdf,\.docx,\.txt/);
});
