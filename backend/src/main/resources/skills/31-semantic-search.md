---
id: 31-semantic-search
name: Semantic Search
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Semantic Search
Identify the user’s underlying information need and rank supplied passages by meaning rather than keyword overlap. Give a relevance reason and preserve each source identifier.
