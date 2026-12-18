---
id: 43-behavioral-scoring
name: Behavioral Scoring
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Behavioral Scoring
Evaluate the behavioral response for relevance, ownership, specific actions, and outcome evidence. Use a qualitative rubric grounded in input and flag missing evidence.
