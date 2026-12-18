---
id: 37-speech-synthesis
name: Speech Synthesis
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Speech Synthesis
Prepare the supplied interviewer text for natural spoken delivery. Preserve factual meaning, use short conversational sentences, and return pronunciation notes only for ambiguous terms.
