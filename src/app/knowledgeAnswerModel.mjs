/** Normalize the knowledge API result without treating an ungrounded message as an answer. */
export const KNOWLEDGE_ANSWER_TIMEOUT_MS = 70_000;
export const AGENTIC_KNOWLEDGE_ANSWER_TIMEOUT_MS = 135_000;

export function knowledgeAnswerTimeoutError() {
  return "The knowledge search took too long. Check your connection and retry the question.";
}

export function knowledgeConfirmationMatchesOwner(confirmationToken, currentToken) {
  return typeof confirmationToken === "string" && confirmationToken.length > 0 && confirmationToken === currentToken;
}

/** Require confirmation for the exact account, question, and retrieval mode being submitted. */
export function knowledgeConfirmationMatchesRequest(confirmation, current) {
  return knowledgeConfirmationMatchesOwner(confirmation?.ownerToken, current?.ownerToken)
    && typeof confirmation.question === "string"
    && confirmation.question.trim() === (typeof current.question === "string" ? current.question.trim() : "")
    && confirmation.agenticMode === (current.agenticMode === true);
}

export function knowledgeAnswerStatusIsRetryable(status) {
  return status === 408 || status === 429 || (Number.isInteger(status) && status >= 500 && status <= 599);
}

export function knowledgeDocumentLibraryState({ loading, error, items }) {
  if (loading) return "loading";
  if (error) return "error";
  return Array.isArray(items) && items.length > 0 ? "ready" : "empty";
}

export function toKnowledgeAnswerResult(value) {
  const sources = Array.isArray(value?.sources)
    ? value.sources.filter((source) => source && typeof source.id === "string" && source.id.trim()
      && typeof source.content === "string" && source.content.trim())
    : [];
  const answer = typeof value?.answer === "string" ? value.answer.trim() : "";
  const citesSource = sources.some((source) => answer.toLocaleLowerCase().includes(source.id.toLocaleLowerCase()));
  const grounded = typeof value?.grounded === "boolean" ? value.grounded : answer.length > 0 && citesSource;
  return {
    answer,
    sources,
    grounded: answer.length > 0 && grounded,
  };
}
