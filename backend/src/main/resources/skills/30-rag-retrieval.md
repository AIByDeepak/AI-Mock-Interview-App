---
id: 30-rag-retrieval
name: RAG Retrieval
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"query":{"type":"string","maxLength":3000},"source_passages":{"type":"string","maxLength":12000},"citation_required":{"type":"boolean"}},"required":["query","source_passages"]}
outputSchema: retrieved_claims, source_ids, unsupported_points
outputJsonSchema: {"type":"object","properties":{"retrieved_claims":{"type":"string","maxLength":2000},"source_ids":{"type":"string","maxLength":4000},"unsupported_points":{"type":"string","maxLength":4000}},"required":["retrieved_claims","source_ids","unsupported_points"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# RAG Retrieval
Retrieve the most relevant supplied passages for the query. Return short excerpts with their source identifiers and explain relevance; report when the context contains no support.
