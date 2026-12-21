---
id: 45-ai-report-generation
name: AI Report Generation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"session_evidence":{"type":"string","maxLength":12000},"report_audience":{"type":"string","enum":["candidate","coach","private-self-review"]},"include_limitations":{"type":"boolean"}},"required":["session_evidence","report_audience"]}
outputSchema: summary, evidence_highlights, limitations
outputJsonSchema: {"type":"object","properties":{"summary":{"type":"string","maxLength":4000},"evidence_highlights":{"type":"string","maxLength":4000},"limitations":{"type":"string","maxLength":4000}},"required":["summary","evidence_highlights","limitations"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# AI Report Generation
Create a concise interview report from the supplied transcript and rubric. Separate observed evidence, strengths, gaps, and next steps; avoid unsupported scores or hiring decisions.
