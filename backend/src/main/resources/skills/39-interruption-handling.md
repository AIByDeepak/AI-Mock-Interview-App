---
id: 39-interruption-handling
name: Interruption Handling
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"interrupted_exchange":{"type":"string","maxLength":8000},"interruption_cause":{"type":"string","enum":["clarification","connection","user-interrupt","unknown"]},"user_requested_resume":{"type":"boolean"}},"required":["interrupted_exchange","interruption_cause"]}
outputSchema: interruption_type, response_action, resume_point
outputJsonSchema: {"type":"object","properties":{"interruption_type":{"type":"string","maxLength":4000},"response_action":{"type":"string","maxLength":4000},"resume_point":{"type":"string","maxLength":4000}},"required":["interruption_type","response_action","resume_point"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Interruption Handling
Respond to the interruption context by acknowledging the candidate and deciding whether to pause, clarify, or resume. Keep the response brief, respectful, and relevant.
