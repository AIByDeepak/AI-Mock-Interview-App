---
id: 26-job-description-intelligence
name: Job Description Intelligence
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Job Description Intelligence
Parse the job description into responsibilities, required qualifications, preferred qualifications, and recurring keywords. Separate explicit requirements from inferred themes.
