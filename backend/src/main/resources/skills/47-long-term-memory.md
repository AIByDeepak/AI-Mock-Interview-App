---
id: 47-long-term-memory
name: Long-term Memory
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"candidate_stated_preferences":{"type":"string","maxLength":6000},"confirmed_facts":{"type":"string","maxLength":6000},"retention_consent":{"type":"boolean"}},"required":["candidate_stated_preferences","confirmed_facts"]}
outputSchema: candidate_preferences, confirmed_facts, retention_caveats
outputJsonSchema: {"type":"object","properties":{"candidate_preferences":{"type":"string","maxLength":4000},"confirmed_facts":{"type":"string","maxLength":4000},"retention_caveats":{"type":"string","maxLength":4000}},"required":["candidate_preferences","confirmed_facts","retention_caveats"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Long-term Memory
Extract only durable preferences or learning goals explicitly stated by the user. Return candidate memory items with their evidence and expiration/review suggestion; exclude secrets and sensitive personal data.
