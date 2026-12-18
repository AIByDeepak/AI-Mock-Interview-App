---
id: 50-ai-model-routing
name: AI Model Routing
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# AI Model Routing
Choose among the provider/model options and constraints explicitly supplied in the input. Explain the selection based on capability, latency, and cost preferences; never claim an unavailable model is configured.
