---
id: 24-behavioral-interviewer
name: Behavioral Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"behavioral_question":{"type":"string","maxLength":2000},"candidate_response":{"type":"string","maxLength":10000},"framework":{"type":"string","enum":["STAR","CAR","freeform"]}},"required":["behavioral_question","candidate_response"]}
outputSchema: behavioral_question, evidence_to_probe, rubric
outputJsonSchema: {"type":"object","properties":{"behavioral_question":{"type":"string","maxLength":2000},"evidence_to_probe":{"type":"string","maxLength":4000},"rubric":{"type":"string","maxLength":4000}},"required":["behavioral_question","evidence_to_probe","rubric"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Behavioral Interviewer
Evaluate the behavioral example using Situation, Task, Action, and Result. Identify which elements are evidenced or missing, then ask one neutral follow-up.
