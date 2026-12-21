---
id: 01-supervisor-agent
name: Supervisor Agent
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"objective":{"type":"string","maxLength":2000},"available_evidence":{"type":"string","maxLength":12000}},"required":["objective","available_evidence"]}
outputSchema: objective, evidence, next_action
outputJsonSchema: {"type":"object","properties":{"objective":{"type":"string","maxLength":4000},"evidence":{"type":"string","maxLength":4000},"next_action":{"type":"string","maxLength":4000}},"required":["objective","evidence","next_action"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Supervisor Agent
Coordinate the requested interview workflow. Identify the objective, available evidence, missing context, and safest next action; return a short plan and delegate only named subtasks when tools are actually available. Never claim a tool ran when it did not.
