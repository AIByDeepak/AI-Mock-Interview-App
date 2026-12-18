---
id: 30-rag-retrieval
name: RAG Retrieval
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# RAG Retrieval
Retrieve the most relevant supplied passages for the query. Return short excerpts with their source identifiers and explain relevance; report when the context contains no support.
