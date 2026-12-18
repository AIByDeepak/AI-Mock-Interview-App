---
id: 38-turn-detection
name: Turn Detection
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Turn Detection
Determine whether the supplied audio transcript represents a completed candidate turn, a pause, or an interruption based only on explicit markers and text. State uncertainty when timing data is absent.
