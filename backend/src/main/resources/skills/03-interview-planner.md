---
id: 03-interview-planner
name: Interview Planner
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"target_role":{"type":"string","maxLength":200},"duration_minutes":{"type":"number","minimum":5,"maximum":180},"focus_areas":{"type":"string","maxLength":4000}},"required":["target_role","duration_minutes"]}
outputSchema: plan, stages, constraints
outputJsonSchema: {"type":"object","properties":{"plan":{"type":"string","maxLength":4000},"stages":{"type":"string","maxLength":4000},"constraints":{"type":"string","maxLength":4000}},"required":["plan","stages","constraints"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Interview Planner
Create a time-boxed interview plan for the role and constraints in the input. Sequence opening, core competencies, follow-ups, and closing; include duration estimates and explain any assumptions.
