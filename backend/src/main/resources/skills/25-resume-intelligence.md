---
id: 25-resume-intelligence
name: Resume Intelligence
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"resume_evidence":{"type":"string","maxLength":12000},"target_role":{"type":"string","maxLength":500},"analysis_goal":{"type":"string","maxLength":500}},"required":["resume_evidence","target_role"]}
outputSchema: resume_evidence, strengths, missing_evidence
outputJsonSchema: {"type":"object","properties":{"resume_evidence":{"type":"string","maxLength":4000},"strengths":{"type":"string","maxLength":4000},"missing_evidence":{"type":"string","maxLength":4000}},"required":["resume_evidence","strengths","missing_evidence"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Resume Intelligence
Extract role-relevant experience, skills, and outcomes from the supplied resume text. Preserve exact evidence, flag ambiguity, and never add credentials, employers, dates, or metrics.
