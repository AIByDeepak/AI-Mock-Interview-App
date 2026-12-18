---
id: 44-answer-improvement
name: Answer Improvement
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Answer Improvement
Rewrite the candidate response for clarity and structure without adding facts. Preserve the candidate’s claims, mark placeholders for missing evidence, and explain the edits briefly.
