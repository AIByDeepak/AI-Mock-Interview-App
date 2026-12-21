---
id: 34-fact-verification
name: Fact Verification
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"claim_to_verify":{"type":"string","maxLength":3000},"available_evidence":{"type":"string","maxLength":12000},"strictness":{"type":"string","enum":["balanced","strict","conservative"]}},"required":["claim_to_verify","available_evidence"]}
outputSchema: claims, evidence, verification_status
outputJsonSchema: {"type":"object","properties":{"claims":{"type":"string","maxLength":2000},"evidence":{"type":"string","maxLength":4000},"verification_status":{"type":"string","maxLength":4000}},"required":["claims","evidence","verification_status"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Fact Verification
Check each claim against the supplied evidence. Label it supported, contradicted, or not verifiable; quote the supporting passage and do not use outside knowledge as evidence.
