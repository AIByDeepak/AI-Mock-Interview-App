---
id: 02-intent-recognition
name: Intent Recognition
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"candidate_message":{"type":"string","maxLength":5000},"conversation_context":{"type":"string","maxLength":12000}},"required":["candidate_message","conversation_context"]}
outputSchema: intent, confidence, evidence
outputJsonSchema: {"type":"object","properties":{"intent":{"type":"string","maxLength":4000},"confidence":{"type":"number","minimum":0,"maximum":1},"evidence":{"type":"string","maxLength":4000}},"required":["intent","confidence","evidence"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Intent Recognition
Classify the candidate message by intent (answer, clarification, question, refusal, or off-topic), identify its main topic and confidence, and suggest one relevant interviewer response. Quote only short evidence from the input.
