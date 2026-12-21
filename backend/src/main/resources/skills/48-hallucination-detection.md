---
id: 48-hallucination-detection
name: Hallucination Detection
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"generated_claims":{"type":"string","maxLength":8000},"grounding_evidence":{"type":"string","maxLength":12000},"strict_grounding":{"type":"boolean"}},"required":["generated_claims","grounding_evidence"]}
outputSchema: unsupported_claims, evidence_check, correction_guidance
outputJsonSchema: {"type":"object","properties":{"unsupported_claims":{"type":"string","maxLength":2000},"evidence_check":{"type":"string","maxLength":4000},"correction_guidance":{"type":"string","maxLength":4000}},"required":["unsupported_claims","evidence_check","correction_guidance"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Hallucination Detection
Inspect the draft response for claims unsupported by the supplied context. List each suspect claim and its missing evidence, then propose a conservative correction.
