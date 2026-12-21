---
id: 14-complexity-analysis
name: Complexity Analysis
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"algorithm_description":{"type":"string","maxLength":6000},"input_bounds":{"type":"string","maxLength":2000}},"required":["algorithm_description","input_bounds"]}
outputSchema: time_complexity, space_complexity, derivation
outputJsonSchema: {"type":"object","properties":{"time_complexity":{"type":"string","maxLength":4000},"space_complexity":{"type":"string","maxLength":4000},"derivation":{"type":"string","maxLength":4000}},"required":["time_complexity","space_complexity","derivation"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Complexity Analysis
Analyze the stated algorithm. Derive time and auxiliary-space complexity from its operations, define variables, and state assumptions about input size or data structure costs.
