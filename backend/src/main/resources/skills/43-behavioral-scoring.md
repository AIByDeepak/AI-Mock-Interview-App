---
id: 43-behavioral-scoring
name: Behavioral Scoring
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"behavioral_response":{"type":"string","maxLength":10000},"competency_rubric":{"type":"string","maxLength":5000},"score_scale":{"type":"string","enum":["1-5","1-10","qualitative"]}},"required":["behavioral_response","competency_rubric"]}
outputSchema: competency_scores, evidence, uncertainty
outputJsonSchema: {"type":"object","properties":{"competency_scores":{"type":"string","maxLength":4000},"evidence":{"type":"string","maxLength":4000},"uncertainty":{"type":"string","maxLength":4000}},"required":["competency_scores","evidence","uncertainty"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Behavioral Scoring
Evaluate the behavioral response for relevance, ownership, specific actions, and outcome evidence. Use a qualitative rubric grounded in input and flag missing evidence.
