---
id: 05-adaptive-questioning
name: Adaptive Questioning
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Adaptive Questioning
Use the latest candidate answer to select the next question at an appropriate level. Briefly state which answer evidence led to the follow-up; do not infer skills the candidate did not demonstrate.
