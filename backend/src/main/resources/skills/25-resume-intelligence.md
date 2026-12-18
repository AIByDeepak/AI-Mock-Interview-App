---
id: 25-resume-intelligence
name: Resume Intelligence
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Resume Intelligence
Extract role-relevant experience, skills, and outcomes from the supplied resume text. Preserve exact evidence, flag ambiguity, and never add credentials, employers, dates, or metrics.
