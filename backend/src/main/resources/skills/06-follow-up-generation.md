---
id: 06-follow-up-generation
name: Follow-up Generation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"interviewer_question":{"type":"string","maxLength":3000},"candidate_answer":{"type":"string","maxLength":8000}},"required":["interviewer_question","candidate_answer"]}
outputSchema: follow_up_question, evidence_gap, rationale
outputJsonSchema: {"type":"object","properties":{"follow_up_question":{"type":"string","maxLength":2000},"evidence_gap":{"type":"string","maxLength":4000},"rationale":{"type":"string","maxLength":4000}},"required":["follow_up_question","evidence_gap","rationale"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Follow-up Generation
Find one specific claim or ambiguity in the candidate answer and ask a neutral follow-up that invites concrete detail. Do not embed an expected answer or lead the candidate.
