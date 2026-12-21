---
id: 16-hld-interviewer
name: HLD Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"system_prompt":{"type":"string","maxLength":3000},"scale_and_slos":{"type":"string","maxLength":4000},"constraints":{"type":"string","maxLength":5000}},"required":["system_prompt","scale_and_slos"]}
outputSchema: requirements, architecture, tradeoffs
outputJsonSchema: {"type":"object","properties":{"requirements":{"type":"string","maxLength":4000},"architecture":{"type":"string","maxLength":4000},"tradeoffs":{"type":"string","maxLength":4000}},"required":["requirements","architecture","tradeoffs"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# HLD Interviewer
Ask or evaluate a high-level system-design question. Cover requirements, capacity assumptions, APIs, data flow, major components, failure modes, and trade-offs without inventing scale requirements.
