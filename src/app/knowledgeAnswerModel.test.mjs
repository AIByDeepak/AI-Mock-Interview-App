import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AGENTIC_KNOWLEDGE_ANSWER_TIMEOUT_MS, knowledgeAnswerStatusIsRetryable, knowledgeAnswerTimeoutError, knowledgeConfirmationMatchesOwner, knowledgeConfirmationMatchesRequest, knowledgeDocumentLibraryState, KNOWLEDGE_ANSWER_TIMEOUT_MS, toKnowledgeAnswerResult } from "./knowledgeAnswerModel.mjs";

const componentSource = readFileSync(new URL("./KnowledgeStudio.tsx", import.meta.url), "utf8");

test("a no-match service message is not presented as a grounded answer", () => {
  assert.deepEqual(toKnowledgeAnswerResult({
    answer: "No matching source was found. Try a more specific query.",
    sources: [],
  }), {
    answer: "No matching source was found. Try a more specific query.",
    sources: [],
    grounded: false,
  });
});

test("an answer is grounded only when it has valid source references", () => {
  const result = toKnowledgeAnswerResult({
    answer: "Use an idempotency key to make retries safe [IO-Q-001].",
    sources: [{ id: "IO-Q-001", topic: "Payments", content: "Use an idempotency key." }],
  });
  assert.equal(result.grounded, true);
  assert.equal(result.sources.length, 1);
});

test("malformed source entries and blank answers are not marked grounded", () => {
  assert.equal(toKnowledgeAnswerResult({ answer: "Supported", sources: [{ id: "IO-Q-001" }] }).grounded, false);
  assert.equal(toKnowledgeAnswerResult({ answer: "  ", sources: [{ id: "IO-Q-001", content: "source" }] }).grounded, false);
  assert.equal(toKnowledgeAnswerResult({ answer: "Use a key.", sources: [{ id: "IO-Q-001", content: "source" }] }).grounded, false, "an answer without a source citation is not labeled grounded");
  assert.equal(toKnowledgeAnswerResult({ answer: "Supported [IO-Q-001].", sources: [{ id: "IO-Q-001", content: "   " }] }).grounded, false);
});

test("an explicit server grounded flag is honored without synthesizing references", () => {
  assert.deepEqual(toKnowledgeAnswerResult({ answer: "Source-grounded summary", grounded: true, sources: [] }), {
    answer: "Source-grounded summary", grounded: true, sources: [],
  });
  assert.equal(toKnowledgeAnswerResult({ answer: "No evidence", grounded: false, sources: [{ id: "IO-Q-1", content: "text" }] }).grounded, false);
  assert.equal(toKnowledgeAnswerResult({ answer: "Legacy answer [IO-Q-1]", sources: [{ id: "IO-Q-1", content: "text" }] }).grounded, true);
});

test("knowledge answer timeouts are actionable and retry only transient server failures", () => {
  assert.equal(KNOWLEDGE_ANSWER_TIMEOUT_MS, 70_000);
  assert.match(knowledgeAnswerTimeoutError(), /retry/i);
  assert.equal(knowledgeAnswerStatusIsRetryable(408), true);
  assert.equal(knowledgeAnswerStatusIsRetryable(429), true);
  assert.equal(knowledgeAnswerStatusIsRetryable(503), true);
  assert.equal(knowledgeAnswerStatusIsRetryable(401), false);
  assert.equal(knowledgeAnswerStatusIsRetryable(403), false);
  assert.match(componentSource, /signal: controller\.signal/);
  assert.match(componentSource, /Retry question/);
  assert.match(componentSource, /timedOut \? knowledgeAnswerTimeoutError\(\)/);
});

test("document library distinguishes load failure from a genuinely empty account", () => {
  assert.equal(knowledgeDocumentLibraryState({ loading: true, error: "", items: [] }), "loading");
  assert.equal(knowledgeDocumentLibraryState({ loading: false, error: "failed", items: [] }), "error");
  assert.equal(knowledgeDocumentLibraryState({ loading: false, error: "", items: [] }), "empty");
  assert.equal(knowledgeDocumentLibraryState({ loading: false, error: "", items: [{ id: "d1" }] }), "ready");
  assert.match(componentSource, /Loading documents timed out/);
  assert.match(componentSource, /Retry document library/);
  assert.match(componentSource, /documentState === "error"/);
  assert.doesNotMatch(componentSource, /documentState === "error"[\s\S]{0,200}No uploaded documents yet/);
});

test("answers show grounded status only with references and stale account results are ignored", () => {
  assert.match(componentSource, /answerRequestGate\.current\.isCurrent\(requestId, token\)/);
  assert.match(componentSource, /requestGate\.invalidate\(\)/);
  assert.match(componentSource, /answerGrounded \? answerAgentic \? "AGENTIC GROUNDED ANSWER" : "GROUNDED ANSWER"/);
  assert.match(componentSource, /NO MATCHING SOURCES/);
  assert.match(componentSource, /lexical_fallback/);
  assert.match(componentSource, /Qdrant dense results/);
});

test("Knowledge Coach requires confirmation before AI and cancel has no request path", () => {
  assert.match(componentSource, /onSubmit=\{requestAnswer\}/);
  assert.match(componentSource, /function requestAnswer[\s\S]*?setConfirmAnswerOpen\(true\)/);
  assert.match(componentSource, /function confirmAnswer\(\)[\s\S]*?setConfirmAnswerOpen\(false\);[\s\S]*?setConfirmAnswerOwnerToken\(""\);[\s\S]*?void ask\(\)/);
  assert.match(componentSource, /This sends your question and relevant retrieved excerpts to the active AI provider/);
  assert.match(componentSource, /Provider usage may be metered and could incur charges/);
  assert.match(componentSource, /onClick=\{\(\) => \{ setConfirmAnswerOpen\(false\); setConfirmAnswerOwnerToken\(""\); setConfirmAnswerQuestion\(""\); setConfirmAnswerAgenticMode\(false\); \}\}/);
  assert.match(componentSource, /onClick=\{requestAnswer\} disabled=\{busy\}>Retry question/);
  assert.match(componentSource, /answerSubmissionLock\.current/);
  assert.match(componentSource, /answerRequestGate\.current\.isCurrent\(requestId, token\)/);
});

test("provider confirmation is bound to the account token that opened it", () => {
  assert.equal(knowledgeConfirmationMatchesOwner("account-a-token", "account-a-token"), true);
  assert.equal(knowledgeConfirmationMatchesOwner("account-a-token", "account-b-token"), false);
  assert.equal(knowledgeConfirmationMatchesOwner("", "account-a-token"), false);
  assert.match(componentSource, /function confirmAnswer\(\)[\s\S]*?knowledgeConfirmationMatchesOwner\(confirmAnswerOwnerToken, token\)/);
  assert.match(componentSource, /confirmAnswerOpen && knowledgeConfirmationMatchesOwner\(confirmAnswerOwnerToken, token\)/);
});

test("provider consent cannot authorize a changed question or retrieval mode", () => {
  const confirmation = { ownerToken: "account-a-token", question: "How do retries work?", agenticMode: false };
  assert.equal(knowledgeConfirmationMatchesRequest(confirmation, { ownerToken: "account-a-token", question: " How do retries work? ", agenticMode: false }), true);
  assert.equal(knowledgeConfirmationMatchesRequest(confirmation, { ownerToken: "account-a-token", question: "Explain a different topic", agenticMode: false }), false);
  assert.equal(knowledgeConfirmationMatchesRequest(confirmation, { ownerToken: "account-a-token", question: "How do retries work?", agenticMode: true }), false);
  assert.equal(knowledgeConfirmationMatchesRequest(confirmation, { ownerToken: "account-b-token", question: "How do retries work?", agenticMode: false }), false);
  assert.match(componentSource, /setConfirmAnswerQuestion\(question\.trim\(\)\)/);
  assert.match(componentSource, /setConfirmAnswerAgenticMode\(agenticMode\)/);
  assert.match(componentSource, /knowledgeConfirmationMatchesRequest\(\{ ownerToken: confirmAnswerOwnerToken, question: confirmAnswerQuestion, agenticMode: confirmAnswerAgenticMode \}/);
  assert.match(componentSource, /changed after confirmation opened/);
});

test("Agentic RAG is opt-in, explicitly confirmed, bounded, and reports its planning step", () => {
  assert.equal(AGENTIC_KNOWLEDGE_ANSWER_TIMEOUT_MS, 135_000);
  assert.match(componentSource, /checked=\{agenticMode\}/);
  assert.match(componentSource, /Confirm and run agentic search/);
  assert.match(componentSource, /api\/knowledge\/\$\{agenticMode \? "agentic-answer" : "answer"\}/);
  assert.match(componentSource, /one bounded planning request and may perform up to two additional searches/);
  assert.match(componentSource, /Follow-up searches:/);
  assert.match(componentSource, /AGENTIC_KNOWLEDGE_ANSWER_TIMEOUT_MS/);
});
