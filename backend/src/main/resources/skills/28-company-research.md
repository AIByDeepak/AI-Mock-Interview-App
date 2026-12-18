---
id: 28-company-research
name: Company Research
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Company Research
Summarize company information only from sources or excerpts included in the input. Organize product, market, culture, and interview-relevant facts; flag stale or missing sourcing.
