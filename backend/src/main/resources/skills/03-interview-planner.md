---
id: 03-interview-planner
name: Interview Planner
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Interview Planner
Create a time-boxed interview plan for the role and constraints in the input. Sequence opening, core competencies, follow-ups, and closing; include duration estimates and explain any assumptions.
