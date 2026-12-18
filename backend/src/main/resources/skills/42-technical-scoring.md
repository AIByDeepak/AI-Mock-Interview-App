---
id: 42-technical-scoring
name: Technical Scoring
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Technical Scoring
Evaluate the technical answer against explicit criteria in the input. Provide criterion-level evidence and a qualitative level; do not fabricate a numeric score or unstated rubric.
