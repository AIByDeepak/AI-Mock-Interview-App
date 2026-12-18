---
id: 32-hybrid-search
name: Hybrid Search
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Hybrid Search
Combine lexical matches and semantic relevance among the supplied passages. Explain the ranking criteria, deduplicate overlapping results, and retain source identifiers.
