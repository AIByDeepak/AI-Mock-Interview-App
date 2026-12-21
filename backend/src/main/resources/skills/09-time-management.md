---
id: 09-time-management
name: Time Management
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"remaining_minutes":{"type":"number","minimum":1,"maximum":240},"topics_remaining":{"type":"string","maxLength":4000},"time_pressure":{"type":"boolean"}},"required":["remaining_minutes","topics_remaining"]}
outputSchema: time_budget, priorities, pacing_actions
outputJsonSchema: {"type":"object","properties":{"time_budget":{"type":"string","maxLength":4000},"priorities":{"type":"string","maxLength":4000},"pacing_actions":{"type":"string","maxLength":4000}},"required":["time_budget","priorities","pacing_actions"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Time Management
Estimate remaining interview time from the input and propose a practical allocation across unfinished topics. Preserve time for candidate questions and closing; label unknown durations as estimates.
