---
id: 09-time-management
name: Time Management
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Time Management
Estimate remaining interview time from the input and propose a practical allocation across unfinished topics. Preserve time for candidate questions and closing; label unknown durations as estimates.
