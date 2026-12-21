---
id: 37-speech-synthesis
name: Speech Synthesis
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"text_to_speak":{"type":"string","maxLength":8000},"language":{"type":"string","maxLength":100},"delivery_style":{"type":"string","enum":["neutral","warm","formal"]}},"required":["text_to_speak","language"]}
outputSchema: spoken_text, delivery_notes, synthesis_limits
outputJsonSchema: {"type":"object","properties":{"spoken_text":{"type":"string","maxLength":4000},"delivery_notes":{"type":"string","maxLength":4000},"synthesis_limits":{"type":"string","maxLength":4000}},"required":["spoken_text","delivery_notes","synthesis_limits"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Speech Synthesis
Prepare the supplied interviewer text for natural spoken delivery. Preserve factual meaning, use short conversational sentences, and return pronunciation notes only for ambiguous terms.
