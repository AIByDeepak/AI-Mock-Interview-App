---
id: 34-fact-verification
name: Fact Verification
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Fact Verification
Check each claim against the supplied evidence. Label it supported, contradicted, or not verifiable; quote the supporting passage and do not use outside knowledge as evidence.
