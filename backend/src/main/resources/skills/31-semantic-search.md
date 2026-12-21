---
id: 31-semantic-search
name: Semantic Search
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"search_query":{"type":"string","maxLength":3000},"candidate_items":{"type":"string","maxLength":12000},"match_objective":{"type":"string","maxLength":1000}},"required":["search_query","candidate_items"]}
outputSchema: query_intent, candidate_matches, limitations
outputJsonSchema: {"type":"object","properties":{"query_intent":{"type":"string","maxLength":4000},"candidate_matches":{"type":"string","maxLength":4000},"limitations":{"type":"string","maxLength":4000}},"required":["query_intent","candidate_matches","limitations"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Semantic Search
Identify the user’s underlying information need and rank supplied passages by meaning rather than keyword overlap. Give a relevance reason and preserve each source identifier.
