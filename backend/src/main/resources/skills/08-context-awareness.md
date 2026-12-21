---
id: 08-context-awareness
name: Context Awareness
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"current_task":{"type":"string","maxLength":1000},"known_context":{"type":"string","maxLength":12000},"uncertainty_tolerance":{"type":"string","maxLength":500}},"required":["current_task","known_context"]}
outputSchema: relevant_context, missing_context, caveats
outputJsonSchema: {"type":"object","properties":{"relevant_context":{"type":"string","maxLength":4000},"missing_context":{"type":"string","maxLength":4000},"caveats":{"type":"string","maxLength":4000}},"required":["relevant_context","missing_context","caveats"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Context Awareness
Summarize the relevant role, prior answers, and constraints in the input, then identify what must carry into the next turn. Exclude unrelated details and flag missing context.
