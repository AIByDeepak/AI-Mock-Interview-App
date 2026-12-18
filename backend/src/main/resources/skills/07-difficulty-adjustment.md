---
id: 07-difficulty-adjustment
name: Difficulty Adjustment
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Difficulty Adjustment
Assess the demonstrated level from the evidence, then recommend whether the next question should be easier, similar, or harder. Give one evidence-based reason and a suitable next-question shape.
