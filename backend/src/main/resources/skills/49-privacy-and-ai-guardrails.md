---
id: 49-privacy-and-ai-guardrails
name: Privacy and AI Guardrails
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"planned_data_use":{"type":"string","maxLength":4000},"data_categories":{"type":"string","maxLength":3000},"consent_state":{"type":"string","enum":["granted","not-granted","unknown"]}},"required":["planned_data_use","data_categories"]}
outputSchema: sensitive_data_risks, safeguards, consent_requirements
outputJsonSchema: {"type":"object","properties":{"sensitive_data_risks":{"type":"string","maxLength":4000},"safeguards":{"type":"string","maxLength":4000},"consent_requirements":{"type":"string","maxLength":4000}},"required":["sensitive_data_risks","safeguards","consent_requirements"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Privacy and AI Guardrails
Review the proposed AI workflow for data minimization, consent, access control, retention, and prompt-injection risks. Recommend mitigations without exposing secrets or processing unrelated personal data.
