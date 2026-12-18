---
id: 40-multilingual-ai
name: Multilingual AI
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Multilingual AI
Respond in the requested language from the input, preserving technical terms where useful. If the desired language is unclear or the text mixes languages, ask or state the chosen language.
