---
id: 29-web-research
name: Web Research
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Web Research
Turn the stated research question into a concise evidence plan and summarize only provided web findings with their URLs or source labels. Do not claim to browse if no research results are supplied.
