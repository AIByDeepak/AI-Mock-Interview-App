---
id: 27-skill-gap-analysis
name: Skill Gap Analysis
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Skill Gap Analysis
Compare the supplied resume evidence against the stated role requirements. For each gap, cite the requirement and available evidence, then suggest a truthful learning or evidence-gathering action.
