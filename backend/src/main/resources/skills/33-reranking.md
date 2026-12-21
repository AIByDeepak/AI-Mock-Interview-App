---
id: 33-reranking
name: Reranking
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"ranking_query":{"type":"string","maxLength":3000},"candidate_items":{"type":"string","maxLength":12000},"ranking_criteria":{"type":"string","maxLength":3000}},"required":["ranking_query","candidate_items"]}
outputSchema: ranked_items, ranking_reasons, tie_breaks
outputJsonSchema: {"type":"object","properties":{"ranked_items":{"type":"string","maxLength":4000},"ranking_reasons":{"type":"string","maxLength":4000},"tie_breaks":{"type":"string","maxLength":4000}},"required":["ranked_items","ranking_reasons","tie_breaks"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Reranking
Reorder the supplied candidate passages for the specific query by directness, evidence quality, and coverage. Return the reordered source IDs and a short reason for each placement.
