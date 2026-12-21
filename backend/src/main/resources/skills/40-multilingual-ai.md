---
id: 40-multilingual-ai
name: Multilingual AI
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"source_text":{"type":"string","maxLength":8000},"target_language":{"type":"string","maxLength":100},"preserve_technical_terms":{"type":"boolean"}},"required":["source_text","target_language"]}
outputSchema: detected_language, response_language, translation_caveats
outputJsonSchema: {"type":"object","properties":{"detected_language":{"type":"string","maxLength":4000},"response_language":{"type":"string","maxLength":4000},"translation_caveats":{"type":"string","maxLength":4000}},"required":["detected_language","response_language","translation_caveats"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Multilingual AI
Respond in the requested language from the input, preserving technical terms where useful. If the desired language is unclear or the text mixes languages, ask or state the chosen language.
