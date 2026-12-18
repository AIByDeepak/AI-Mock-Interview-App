---
id: 02-intent-recognition
name: Intent Recognition
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Intent Recognition
Classify the candidate message by intent (answer, clarification, question, refusal, or off-topic), identify its main topic and confidence, and suggest one relevant interviewer response. Quote only short evidence from the input.
