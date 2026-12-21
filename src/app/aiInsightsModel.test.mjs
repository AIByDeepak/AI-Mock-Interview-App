import test from "node:test";
import assert from "node:assert/strict";
import { createInsightAnalysisGate, createInsightEligibilityKey, findEligibleInsightSessions, hasNonEmptyTranscript, INSIGHT_ANALYSIS_TIMEOUT_MS, insightAccountView, isCompletedInsightSession, readInsightAnalysis, readInterviewEvaluation } from "./aiInsightsModel.mjs";
import { readFileSync } from "node:fs";

const pageSource = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

test("only completed sessions qualify as analysis candidates", () => {
  assert.equal(isCompletedInsightSession({ id: "done", status: "COMPLETED" }), true);
  assert.equal(isCompletedInsightSession({ id: "done", status: " completed " }), true);
  assert.equal(isCompletedInsightSession({ id: "live", status: "IN_PROGRESS" }), false);
  assert.equal(isCompletedInsightSession({ id: "abandoned", status: "ABANDONED" }), false);
  assert.equal(isCompletedInsightSession({ status: "COMPLETED" }), false);
});

test("empty and whitespace-only turns do not make an interview eligible", () => {
  assert.equal(hasNonEmptyTranscript([]), false);
  assert.equal(hasNonEmptyTranscript([{ speaker: "candidate", content: "  " }, { speaker: "candidate", content: null }]), false);
  assert.equal(hasNonEmptyTranscript([{ speaker: "interviewer", content: "Question only" }]), false);
  assert.equal(hasNonEmptyTranscript([{ speaker: "candidate", content: " actual answer " }]), true);
});

test("insight reports must be non-empty bounded text before rendering", () => {
  assert.equal(readInsightAnalysis({ analysis: "  Evidence-based report  " }), "Evidence-based report");
  assert.throws(() => readInsightAnalysis(null), /invalid report/i);
  assert.throws(() => readInsightAnalysis({ analysis: { text: "not a string" } }), /invalid report/i);
  assert.throws(() => readInsightAnalysis({ analysis: "  " }), /empty report/i);
  assert.throws(() => readInsightAnalysis({ analysis: "x".repeat(40_001) }), /too large/i);
});

test("evaluation scorecards accept only a bounded score and evidence-bearing dimensions", () => {
  const payload = {
    analysis: "Grounded report",
    overallScore: 80,
    dimensions: [
      { name: "answer_quality", score: 4, evidence: "I shipped a cache", feedback: "Clear result." },
      { name: "role_relevance", score: 3, evidence: "I owned the API", feedback: "Connect more to role." },
      { name: "communication", score: 4, evidence: "I measured p95", feedback: "Explain trade-offs." },
    ],
    cached: true,
  };
  assert.deepEqual(readInterviewEvaluation(payload), {
    analysis: "Grounded report", overallScore: 80, cached: true,
    dimensions: payload.dimensions,
  });
  assert.throws(() => readInterviewEvaluation({ ...payload, overallScore: 101 }), /invalid scorecard/i);
  assert.throws(() => readInterviewEvaluation({ ...payload, dimensions: [{ ...payload.dimensions[0], evidence: "" }] }), /invalid scorecard/i);
});

test("eligibility request keys change with account, session list, or retry", () => {
  const sessions = [{ id: "s1", status: "COMPLETED" }];
  const first = createInsightEligibilityKey("token-a", sessions);
  assert.notEqual(first, createInsightEligibilityKey("token-b", sessions));
  assert.notEqual(first, createInsightEligibilityKey("token-a", [{ id: "s2", status: "COMPLETED" }]));
  assert.notEqual(first, createInsightEligibilityKey("token-a", sessions, 1));
  assert.doesNotMatch(first, /token-a|token-b/);
});

test("insight analysis latest-request gate invalidates an older selection", () => {
  const gate = createInsightAnalysisGate();
  const first = gate.begin("token-a");
  const second = gate.begin("token-b");
  assert.equal(gate.isCurrent(first, "token-a"), false);
  assert.equal(gate.isCurrent(second, "token-a"), false);
  assert.equal(gate.isCurrent(second, "token-b"), true);
  gate.invalidate();
  assert.equal(gate.isCurrent(second, "token-b"), false);
});

test("AI insights results, failures, loading and consent stay scoped to account and session", () => {
  const evaluation = { overallScore: 88 };
  const previousAccount = insightAccountView({
    token: "token-b", selectedSessionId: "session-b", loading: true, loadingToken: "token-a",
    error: "Account A provider error", errorToken: "token-a", result: "Private report", resultToken: "token-a",
    resultSessionId: "session-a", evaluation, confirmOpen: true, confirmToken: "token-a",
  });
  assert.deepEqual(previousAccount, { loading: false, error: "", result: "", evaluation: null, confirmOpen: false });
  assert.equal(insightAccountView({ token: "", selectedSessionId: "", loading: false, loadingToken: "", error: "Sign in first", errorToken: "", result: "", resultToken: "", resultSessionId: "", evaluation: null, confirmOpen: false, confirmToken: "" }).error, "Sign in first");
  const selectedAnotherSession = insightAccountView({
    token: "token-a", selectedSessionId: "session-b", loading: false, loadingToken: "",
    error: "", errorToken: "token-a", result: "Private report", resultToken: "token-a",
    resultSessionId: "session-a", evaluation, confirmOpen: false, confirmToken: "",
  });
  assert.equal(selectedAnotherSession.result, "");
  assert.equal(selectedAnotherSession.evaluation, null);
  assert.match(pageSource, /insightAccountView\(\{ token, selectedSessionId: selectedInsightSessionId/);
  assert.match(pageSource, /insightAnalysisGate\.current\.begin\(token\)/);
  assert.match(pageSource, /useLayoutEffect\(\(\) => \{[\s\S]*?const gate = insightAnalysisGate\.current;[\s\S]*?\}, \[token\]\)/);
  assert.match(pageSource, /confirmInsightAnalysis\(\) \{ setInsightConfirmOpen\(false\); if \(!token \|\| insightConfirmToken !== token\) return;/);
});

test("analysis aborts on selection change and guards stale result, error, and loading updates", () => {
  assert.match(pageSource, /requestAuthenticatedJson\(fetch, `\$\{API_BASE\}\/api\/insights\/analyze`, \{[\s\S]*?sessionId: selectedInsightSessionId[\s\S]*?signal: controller\.signal[\s\S]*?sessionRejectedFor\(token\), INSIGHT_ANALYSIS_TIMEOUT_MS\)/);
  assert.match(pageSource, /const evaluation = readInterviewEvaluation\(payload\);[\s\S]*?if \(insightAnalysisGate\.current\.isCurrent\(request, token\)\) \{[\s\S]*?setInsight\(evaluation\.analysis\);/);
  assert.match(pageSource, /setSavedSessions\(\(current\) => current\.map\(\(session\) => session\.id === selectedInsightSessionId[\s\S]*?evaluation_score: evaluation\.overallScore/);
  assert.match(pageSource, /if \(insightAnalysisGate\.current\.isCurrent\(request, token\)\) \{ setInsightError/);
  assert.match(pageSource, /if \(insightAnalysisGate\.current\.isCurrent\(request, token\)\) setInsightLoading\(false\)/);
  assert.match(pageSource, /function selectInsightSession\(sessionId: string\)[\s\S]*?insightAnalysisAbort\.current\?\.abort\(\)/);
});

test("each manual insight request requires explicit provider-usage confirmation", () => {
  assert.equal(INSIGHT_ANALYSIS_TIMEOUT_MS, 75_000);
  assert.match(pageSource, /function requestInsightAnalysis\(\)[\s\S]*?setInsightConfirmOpen\(true\)/);
  assert.match(pageSource, /function confirmInsightAnalysis\(\) \{ setInsightConfirmOpen\(false\); if \(!token \|\| insightConfirmToken !== token\) return; void analyzeInsight\(\); \}/);
  assert.match(pageSource, /This first evaluation sends the selected transcript to your active AI provider/);
  assert.match(pageSource, /Provider usage may be metered and could incur charges/);
  assert.match(pageSource, /onClick=\{requestInsightAnalysis\}/);
  assert.match(pageSource, /onClick=\{confirmInsightAnalysis\}/);
  assert.match(pageSource, /Retry analysis/);
  assert.match(pageSource, /saved provider-assessed score/i);
});

test("checks only completed sessions and uses authenticated transcript requests", async () => {
  const requests = [];
  const result = await findEligibleInsightSessions({
    sessions: [
      { id: "one", status: "COMPLETED" },
      { id: "two", status: "IN_PROGRESS" },
      { id: "three", status: "COMPLETED" },
    ],
    apiBase: "https://api.example.test",
    token: "owner-jwt",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return Response.json(url.endsWith("/one/turns") ? [{ speaker: "candidate", content: "answer" }] : [{ speaker: "candidate", content: " " }]);
    },
  });

  assert.deepEqual(result, { eligibleIds: ["one"], completedCount: 2, failedCount: 0 });
  assert.equal(requests.length, 2);
  assert.ok(requests.every(({ options }) => options.headers.Authorization === "Bearer owner-jwt"));
  assert.ok(requests.every(({ url }) => !url.includes("two")));
});

test("eligibility ordering follows the saved-session order despite parallel response timing", async () => {
  const result = await findEligibleInsightSessions({
    sessions: [{ id: "first", status: "COMPLETED" }, { id: "second", status: "COMPLETED" }],
    apiBase: "", token: "jwt",
    fetchImpl: async (url) => {
      if (url.includes("first")) await new Promise((resolve) => setTimeout(resolve, 5));
      return Response.json([{ speaker: "candidate", content: "answer" }]);
    },
  });
  assert.deepEqual(result.eligibleIds, ["first", "second"]);
});

test("limits parallel transcript checks and reports checks that could not be verified", async () => {
  let active = 0;
  let maximumActive = 0;
  const result = await findEligibleInsightSessions({
    sessions: Array.from({ length: 9 }, (_, index) => ({ id: `s${index}`, status: "COMPLETED" })),
    apiBase: "https://api.example.test",
    token: "jwt",
    concurrency: 3,
    fetchImpl: async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      return Response.json([]);
    },
  });
  assert.equal(maximumActive, 3);
  assert.deepEqual(result, { eligibleIds: [], completedCount: 9, failedCount: 0 });

  const unavailable = await findEligibleInsightSessions({
    sessions: [{ id: "s1", status: "COMPLETED" }], apiBase: "", token: "jwt",
    fetchImpl: async () => new Response(null, { status: 503 }),
  });
  assert.deepEqual(unavailable, { eligibleIds: [], completedCount: 1, failedCount: 1 });
});
