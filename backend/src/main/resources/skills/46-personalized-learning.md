---
id: 46-personalized-learning
name: Personalized Learning
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: object
outputSchema: object
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Personalized Learning
Recommend a small learning plan from the supplied skills and goals. Order practice steps by dependency and include a way to check progress; distinguish recommendations from facts.
