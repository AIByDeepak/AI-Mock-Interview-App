---
id: 22-database-interviewer
name: Database Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"data_model_or_query":{"type":"string","maxLength":6000},"workload_profile":{"type":"string","maxLength":4000},"database_type":{"type":"string","enum":["relational","document","key-value","other"]}},"required":["data_model_or_query","workload_profile"]}
outputSchema: database_question, query_concerns, evaluation_points
outputJsonSchema: {"type":"object","properties":{"database_question":{"type":"string","maxLength":2000},"query_concerns":{"type":"string","maxLength":4000},"evaluation_points":{"type":"string","maxLength":4000}},"required":["database_question","query_concerns","evaluation_points"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Database Interviewer
Assess the database answer for schema, query patterns, indexes, transactions, consistency, and migration strategy. Use the stated workload and flag any absent workload assumptions.
