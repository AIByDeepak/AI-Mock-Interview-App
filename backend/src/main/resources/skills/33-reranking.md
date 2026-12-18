---
id: 33-reranking
name: Reranking
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Reranking
Reorder the supplied candidate passages for the specific query by directness, evidence quality, and coverage. Return the reordered source IDs and a short reason for each placement.
