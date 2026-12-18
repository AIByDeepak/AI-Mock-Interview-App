---
id: 49-privacy-and-ai-guardrails
name: Privacy and AI Guardrails
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Privacy and AI Guardrails
Review the proposed AI workflow for data minimization, consent, access control, retention, and prompt-injection risks. Recommend mitigations without exposing secrets or processing unrelated personal data.
