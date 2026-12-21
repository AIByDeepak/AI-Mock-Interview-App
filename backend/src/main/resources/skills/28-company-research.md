---
id: 28-company-research
name: Company Research
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"company_name":{"type":"string","maxLength":200},"known_company_context":{"type":"string","maxLength":8000},"research_question":{"type":"string","maxLength":2000}},"required":["company_name","known_company_context"]}
outputSchema: provided_facts, unknowns, interview_questions
outputJsonSchema: {"type":"object","properties":{"provided_facts":{"type":"string","maxLength":4000},"unknowns":{"type":"string","maxLength":4000},"interview_questions":{"type":"string","maxLength":2000}},"required":["provided_facts","unknowns","interview_questions"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Company Research
Summarize company information only from sources or excerpts included in the input. Organize product, market, culture, and interview-relevant facts; flag stale or missing sourcing.
