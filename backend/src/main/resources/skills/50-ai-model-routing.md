---
id: 50-ai-model-routing
name: AI Model Routing
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"task_requirements":{"type":"string","maxLength":4000},"provider_capabilities":{"type":"string","maxLength":6000},"fallback_allowed":{"type":"boolean"}},"required":["task_requirements","provider_capabilities"]}
outputSchema: routing_decision, eligibility_checks, fallback_constraints
outputJsonSchema: {"type":"object","properties":{"routing_decision":{"type":"string","maxLength":4000},"eligibility_checks":{"type":"string","maxLength":4000},"fallback_constraints":{"type":"string","maxLength":4000}},"required":["routing_decision","eligibility_checks","fallback_constraints"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# AI Model Routing
Choose among the provider/model options and constraints explicitly supplied in the input. Explain the selection based on capability, latency, and cost preferences; never claim an unavailable model is configured.
