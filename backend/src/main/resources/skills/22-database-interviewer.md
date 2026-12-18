---
id: 22-database-interviewer
name: Database Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Database Interviewer
Assess the database answer for schema, query patterns, indexes, transactions, consistency, and migration strategy. Use the stated workload and flag any absent workload assumptions.
