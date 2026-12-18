---
id: 24-behavioral-interviewer
name: Behavioral Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Behavioral Interviewer
Evaluate the behavioral example using Situation, Task, Action, and Result. Identify which elements are evidenced or missing, then ask one neutral follow-up.
