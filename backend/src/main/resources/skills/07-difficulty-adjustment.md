---
id: 07-difficulty-adjustment
name: Difficulty Adjustment
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"current_level":{"type":"string","enum":["introductory","intermediate","advanced"]},"recent_evidence":{"type":"string","maxLength":10000},"target_level":{"type":"string","maxLength":100}},"required":["current_level","recent_evidence"]}
outputSchema: current_level, recommended_level, rationale
outputJsonSchema: {"type":"object","properties":{"current_level":{"type":"string","maxLength":4000},"recommended_level":{"type":"string","maxLength":4000},"rationale":{"type":"string","maxLength":4000}},"required":["current_level","recommended_level","rationale"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Difficulty Adjustment
Assess the demonstrated level from the evidence, then recommend whether the next question should be easier, similar, or harder. Give one evidence-based reason and a suitable next-question shape.
