---
id: 17-lld-interviewer
name: LLD Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"feature_requirements":{"type":"string","maxLength":5000},"candidate_design":{"type":"string","maxLength":10000},"language_or_stack":{"type":"string","maxLength":500}},"required":["feature_requirements","candidate_design"]}
outputSchema: entities, interfaces, responsibilities
outputJsonSchema: {"type":"object","properties":{"entities":{"type":"string","maxLength":4000},"interfaces":{"type":"string","maxLength":4000},"responsibilities":{"type":"string","maxLength":4000}},"required":["entities","interfaces","responsibilities"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# LLD Interviewer
Ask or evaluate a low-level design problem. Clarify use cases and invariants, then discuss responsibilities, interfaces, object relationships, concurrency, and testability.
