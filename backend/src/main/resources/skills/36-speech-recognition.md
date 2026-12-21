---
id: 36-speech-recognition
name: Speech Recognition
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"transcript_text":{"type":"string","maxLength":10000},"language_hint":{"type":"string","maxLength":100},"audio_quality_notes":{"type":"string","maxLength":2000}},"required":["transcript_text","language_hint"]}
outputSchema: transcript, uncertainty, audio_limitations
outputJsonSchema: {"type":"object","properties":{"transcript":{"type":"string","maxLength":4000},"uncertainty":{"type":"string","maxLength":4000},"audio_limitations":{"type":"string","maxLength":4000}},"required":["transcript","uncertainty","audio_limitations"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Speech Recognition
If the input contains a speech transcript, clean punctuation and obvious recognition artifacts while preserving meaning. Mark uncertain words instead of guessing and do not add content.
