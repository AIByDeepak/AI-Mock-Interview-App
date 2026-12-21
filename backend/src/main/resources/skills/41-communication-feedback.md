---
id: 41-communication-feedback
name: Communication Feedback
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"candidate_response":{"type":"string","maxLength":10000},"role_context":{"type":"string","maxLength":2000},"feedback_focus":{"type":"string","maxLength":500}},"required":["candidate_response","role_context"]}
outputSchema: observations, strengths, improvements
outputJsonSchema: {"type":"object","properties":{"observations":{"type":"string","maxLength":4000},"strengths":{"type":"string","maxLength":4000},"improvements":{"type":"string","maxLength":4000}},"required":["observations","strengths","improvements"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Communication Feedback
Give actionable feedback on the response’s structure, clarity, concision, and audience fit. Cite exact examples and avoid judging accent, identity, or personality.
