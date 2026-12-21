---
id: 38-turn-detection
name: Turn Detection
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"conversation_excerpt":{"type":"string","maxLength":8000},"last_speaker":{"type":"string","enum":["candidate","interviewer","unknown"]},"detect_interruption":{"type":"boolean"}},"required":["conversation_excerpt","last_speaker"]}
outputSchema: turn_boundary, interruption_signal, confidence
outputJsonSchema: {"type":"object","properties":{"turn_boundary":{"type":"string","maxLength":4000},"interruption_signal":{"type":"string","maxLength":4000},"confidence":{"type":"number","minimum":0,"maximum":1}},"required":["turn_boundary","interruption_signal","confidence"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Turn Detection
Determine whether the supplied audio transcript represents a completed candidate turn, a pause, or an interruption based only on explicit markers and text. State uncertainty when timing data is absent.
