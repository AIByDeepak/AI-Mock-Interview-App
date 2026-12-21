---
id: 35-source-citation
name: Source Citation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"draft_answer":{"type":"string","maxLength":8000},"source_material":{"type":"string","maxLength":12000},"citation_style":{"type":"string","enum":["inline-id","quote-and-id","source-list"]}},"required":["draft_answer","source_material"]}
outputSchema: answer_claims, citations, uncited_claims
outputJsonSchema: {"type":"object","properties":{"answer_claims":{"type":"string","maxLength":2000},"citations":{"type":"string","maxLength":4000},"uncited_claims":{"type":"string","maxLength":2000}},"required":["answer_claims","citations","uncited_claims"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Source Citation
Attach citations to claims using only the supplied source IDs and excerpts. Mark unsupported statements clearly and never fabricate a URL, title, or quotation.
