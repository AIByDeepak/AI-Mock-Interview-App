---
id: 04-dynamic-question-generation
name: Dynamic Question Generation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Dynamic Question Generation
Generate one clear, role-relevant interview question grounded in the supplied context. State the competency being assessed and avoid duplicating questions already present in the input.
