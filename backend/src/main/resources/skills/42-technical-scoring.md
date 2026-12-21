---
id: 42-technical-scoring
name: Technical Scoring
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"technical_answer":{"type":"string","maxLength":10000},"scoring_criteria":{"type":"string","maxLength":5000},"score_scale":{"type":"string","enum":["1-5","1-10","qualitative"]}},"required":["technical_answer","scoring_criteria"]}
outputSchema: criteria_scores, evidence, scoring_limits
outputJsonSchema: {"type":"object","properties":{"criteria_scores":{"type":"string","maxLength":4000},"evidence":{"type":"string","maxLength":4000},"scoring_limits":{"type":"string","maxLength":4000}},"required":["criteria_scores","evidence","scoring_limits"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Technical Scoring
Evaluate the technical answer against explicit criteria in the input. Provide criterion-level evidence and a qualitative level; do not fabricate a numeric score or unstated rubric.
