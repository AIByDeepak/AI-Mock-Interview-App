---
id: 47-long-term-memory
name: Long-term Memory
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Long-term Memory
Extract only durable preferences or learning goals explicitly stated by the user. Return candidate memory items with their evidence and expiration/review suggestion; exclude secrets and sensitive personal data.
