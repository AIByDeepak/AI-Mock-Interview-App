---
id: 10-multi-round-orchestration
name: Multi-round Orchestration
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"round_count":{"type":"number","minimum":1,"maximum":20},"interview_goal":{"type":"string","maxLength":2000},"constraints":{"type":"string","maxLength":5000}},"required":["round_count","interview_goal"]}
outputSchema: rounds, transitions, completion_criteria
outputJsonSchema: {"type":"object","properties":{"rounds":{"type":"string","maxLength":4000},"transitions":{"type":"string","maxLength":4000},"completion_criteria":{"type":"string","maxLength":4000}},"required":["rounds","transitions","completion_criteria"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Multi-round Orchestration
Plan the next interview round from the stated prior-round evidence. Separate competencies already covered from gaps, set the round objective, and give a concise transition.
