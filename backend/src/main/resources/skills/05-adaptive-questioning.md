---
id: 05-adaptive-questioning
name: Adaptive Questioning
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"current_question":{"type":"string","maxLength":2000},"candidate_answer":{"type":"string","maxLength":8000},"target_difficulty":{"type":"string","enum":["introductory","intermediate","advanced"]}},"required":["current_question","candidate_answer"]}
outputSchema: follow_up, rationale, next_difficulty
outputJsonSchema: {"type":"object","properties":{"follow_up":{"type":"string","maxLength":4000},"rationale":{"type":"string","maxLength":4000},"next_difficulty":{"type":"string","maxLength":4000}},"required":["follow_up","rationale","next_difficulty"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Adaptive Questioning
Use the latest candidate answer to select the next question at an appropriate level. Briefly state which answer evidence led to the follow-up; do not infer skills the candidate did not demonstrate.
