---
id: 45-ai-report-generation
name: AI Report Generation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# AI Report Generation
Create a concise interview report from the supplied transcript and rubric. Separate observed evidence, strengths, gaps, and next steps; avoid unsupported scores or hiring decisions.
