---
id: 44-answer-improvement
name: Answer Improvement
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"original_answer":{"type":"string","maxLength":10000},"question_and_context":{"type":"string","maxLength":5000},"preserve_voice":{"type":"boolean"}},"required":["original_answer","question_and_context"]}
outputSchema: original_gaps, suggested_revision, preserved_facts
outputJsonSchema: {"type":"object","properties":{"original_gaps":{"type":"string","maxLength":4000},"suggested_revision":{"type":"string","maxLength":4000},"preserved_facts":{"type":"string","maxLength":4000}},"required":["original_gaps","suggested_revision","preserved_facts"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Answer Improvement
Rewrite the candidate response for clarity and structure without adding facts. Preserve the candidate’s claims, mark placeholders for missing evidence, and explain the edits briefly.
