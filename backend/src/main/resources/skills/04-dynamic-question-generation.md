---
id: 04-dynamic-question-generation
name: Dynamic Question Generation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"role":{"type":"string","maxLength":200},"competency":{"type":"string","maxLength":300},"difficulty":{"type":"string","enum":["introductory","intermediate","advanced"]}},"required":["role","competency"]}
outputSchema: question, evaluation_focus, difficulty
outputJsonSchema: {"type":"object","properties":{"question":{"type":"string","maxLength":2000},"evaluation_focus":{"type":"string","maxLength":4000},"difficulty":{"type":"string","maxLength":4000}},"required":["question","evaluation_focus","difficulty"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Dynamic Question Generation
Generate one clear, role-relevant interview question grounded in the supplied context. State the competency being assessed and avoid duplicating questions already present in the input.
