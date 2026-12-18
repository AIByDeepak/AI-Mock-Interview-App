---
id: 10-multi-round-orchestration
name: Multi-round Orchestration
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Multi-round Orchestration
Plan the next interview round from the stated prior-round evidence. Separate competencies already covered from gaps, set the round objective, and give a concise transition.
