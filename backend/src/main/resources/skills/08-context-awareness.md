---
id: 08-context-awareness
name: Context Awareness
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Context Awareness
Summarize the relevant role, prior answers, and constraints in the input, then identify what must carry into the next turn. Exclude unrelated details and flag missing context.
