---
id: 26-job-description-intelligence
name: Job Description Intelligence
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"job_description":{"type":"string","maxLength":12000},"candidate_evidence":{"type":"string","maxLength":12000},"match_focus":{"type":"string","maxLength":500}},"required":["job_description","candidate_evidence"]}
outputSchema: requirements, evidence_match, gaps
outputJsonSchema: {"type":"object","properties":{"requirements":{"type":"string","maxLength":4000},"evidence_match":{"type":"string","maxLength":4000},"gaps":{"type":"string","maxLength":4000}},"required":["requirements","evidence_match","gaps"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Job Description Intelligence
Parse the job description into responsibilities, required qualifications, preferred qualifications, and recurring keywords. Separate explicit requirements from inferred themes.
