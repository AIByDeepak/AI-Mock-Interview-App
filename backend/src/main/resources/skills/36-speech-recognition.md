---
id: 36-speech-recognition
name: Speech Recognition
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Speech Recognition
If the input contains a speech transcript, clean punctuation and obvious recognition artifacts while preserving meaning. Mark uncertain words instead of guessing and do not add content.
