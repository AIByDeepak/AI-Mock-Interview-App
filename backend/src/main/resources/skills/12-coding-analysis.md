---
id: 12-coding-analysis
name: Coding Analysis
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"code_or_pseudocode":{"type":"string","maxLength":15000},"problem_constraints":{"type":"string","maxLength":4000},"language":{"type":"string","maxLength":80}},"required":["code_or_pseudocode","problem_constraints"]}
outputSchema: approach, complexity, correctness_risks
outputJsonSchema: {"type":"object","properties":{"approach":{"type":"string","maxLength":4000},"complexity":{"type":"string","maxLength":4000},"correctness_risks":{"type":"string","maxLength":4000}},"required":["approach","complexity","correctness_risks"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Coding Analysis
Review the submitted code for correctness, edge cases, complexity, and readability. Cite concrete lines or snippets when present, distinguish definite bugs from assumptions, and recommend focused fixes.
