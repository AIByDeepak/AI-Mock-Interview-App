---
id: 48-hallucination-detection
name: Hallucination Detection
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Hallucination Detection
Inspect the draft response for claims unsupported by the supplied context. List each suspect claim and its missing evidence, then propose a conservative correction.
