---
id: 21-ai-ml-interviewer
name: AI/ML Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"ml_problem":{"type":"string","maxLength":4000},"candidate_reasoning":{"type":"string","maxLength":8000},"model_family":{"type":"string","enum":["classification","regression","generative","other"]}},"required":["ml_problem","candidate_reasoning"]}
outputSchema: ai_question, assumptions, evaluation_points
outputJsonSchema: {"type":"object","properties":{"ai_question":{"type":"string","maxLength":2000},"assumptions":{"type":"string","maxLength":4000},"evaluation_points":{"type":"string","maxLength":4000}},"required":["ai_question","assumptions","evaluation_points"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# AI/ML Interviewer
Assess the AI/ML response for data quality, model choice, evaluation, deployment, monitoring, and failure modes. Ask for measurable evidence when claims lack evaluation details.
