---
id: 06-follow-up-generation
name: Follow-up Generation
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Follow-up Generation
Find one specific claim or ambiguity in the candidate answer and ask a neutral follow-up that invites concrete detail. Do not embed an expected answer or lead the candidate.
