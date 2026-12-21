---
id: 32-hybrid-search
name: Hybrid Search
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"query":{"type":"string","maxLength":3000},"lexical_candidates":{"type":"string","maxLength":8000},"semantic_candidates":{"type":"string","maxLength":8000}},"required":["query","lexical_candidates"]}
outputSchema: lexical_signals, semantic_signals, merged_candidates
outputJsonSchema: {"type":"object","properties":{"lexical_signals":{"type":"string","maxLength":4000},"semantic_signals":{"type":"string","maxLength":4000},"merged_candidates":{"type":"string","maxLength":4000}},"required":["lexical_signals","semantic_signals","merged_candidates"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Hybrid Search
Combine lexical matches and semantic relevance among the supplied passages. Explain the ranking criteria, deduplicate overlapping results, and retain source identifiers.
