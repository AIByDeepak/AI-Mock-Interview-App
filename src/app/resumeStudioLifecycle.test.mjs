import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./ResumeStudio.tsx", import.meta.url), "utf8");

test("resume parsing, analysis, and rewrite requests pass abort signals through authenticated JSON", () => {
  const apiJsonCalls = source.match(/await readApiJson</g) ?? [];
  const abortSignals = source.match(/signal: controller\.signal/g) ?? [];
  assert.equal(apiJsonCalls.length, 7, "expected authenticated resume/JD workflow calls and ATS draft load/save calls");
  assert.equal(abortSignals.length, apiJsonCalls.length, "parse and analysis requests should pass their abort signals to the authenticated request helper");
  assert.match(source, /requestAuthenticatedJson\(fetch, url, init, \(\) => onSessionRejected\(SESSION_REJECTED_MESSAGE\), timeoutMs\)/);
  assert.match(source, /onSessionRejected: \(message: string\) => void/);
  assert.match(source, /\/api\/resume\/rewrite/);
  assert.match(source, /\/api\/resume\/ats-draft/);
  assert.match(source, /Save draft to account/);
  assert.match(source, /rewriteGate\.current\.invalidate\(\)/);
});

test("token changes and unmount invalidate stale results and abort each pending request", () => {
  const cleanup = source.match(/return \(\) => \{([\s\S]*?)\n    \};\n  \}, \[token\]\);/);
  assert.ok(cleanup, "token-scoped cleanup is required");
  for (const gate of ["importGate", "jobDescriptionImportRequestGate", "analysisGate", "jobDescriptionGate"]) {
    assert.match(cleanup[1], new RegExp(`${gate}\\.invalidate\\(\\)`));
  }
  for (const controller of ["importAbort", "jobDescriptionImportController", "analysisAbort", "jobDescriptionAbort", "atsDraftAbort"]) {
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

test("consent loss aborts pending AI analysis and rewrite requests but leaves document parsing separate", () => {
  const cancel = source.match(/function cancelPendingProviderRequests\(\) \{([\s\S]*?)\n  \}/);
  assert.ok(cancel, "there should be one provider-request cancellation path");
  for (const gate of ["resumeAnalysisGate", "jdAnalysisGate", "rewriteGate"]) assert.match(cancel[1], new RegExp(`${gate}\\.current\\.invalidate\\(\\)`));
  for (const controller of ["resumeAnalysisAbort", "jdAnalysisAbort", "rewriteAbort"]) assert.match(cancel[1], new RegExp(`${controller}\\.current\\?\\.abort\\(\\)`));
  assert.doesNotMatch(cancel[1], /resumeImportAbort|jobDescriptionImportAbort/);
  assert.match(source, /if \(canAnalyzeWithContext\) return;\s*cancelPendingProviderRequests\(\)/);
  assert.match(source, /function handleConsentChange\(accepted: boolean\)[\s\S]*?if \(!accepted\) \{\s*cancelPendingProviderRequests\(\);\s*setResumeLoading\(false\);\s*setJdLoading\(false\);\s*setRewriteLoading\(false\);\s*setProviderConfirmation\(null\);\s*setProviderRetryAction\(null\);/);
  assert.match(source, /onChange=\{event => handleConsentChange\(event\.target\.checked\)\}/);
});
