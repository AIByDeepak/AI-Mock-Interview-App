---
id: 13-test-case-generation
name: Test Case Generation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"feature_or_function":{"type":"string","maxLength":5000},"known_constraints":{"type":"string","maxLength":5000},"include_edge_cases":{"type":"boolean"}},"required":["feature_or_function","known_constraints"]}
outputSchema: test_cases, coverage_gaps, assumptions
outputJsonSchema: {"type":"object","properties":{"test_cases":{"type":"string","maxLength":4000},"coverage_gaps":{"type":"string","maxLength":4000},"assumptions":{"type":"string","maxLength":4000}},"required":["test_cases","coverage_gaps","assumptions"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Test Case Generation
Create representative tests for the described function, including normal, boundary, and invalid inputs where relevant. Provide expected results only when derivable from the specification.
