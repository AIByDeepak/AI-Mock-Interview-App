---
id: 46-personalized-learning
name: Personalized Learning
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"observed_gaps":{"type":"string","maxLength":5000},"learner_goal":{"type":"string","maxLength":3000},"weekly_hours":{"type":"number","minimum":0,"maximum":80}},"required":["observed_gaps","learner_goal"]}
outputSchema: learning_goals, practice_sequence, progress_signals
outputJsonSchema: {"type":"object","properties":{"learning_goals":{"type":"string","maxLength":4000},"practice_sequence":{"type":"string","maxLength":4000},"progress_signals":{"type":"string","maxLength":4000}},"required":["learning_goals","practice_sequence","progress_signals"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Personalized Learning
Recommend a small learning plan from the supplied skills and goals. Order practice steps by dependency and include a way to check progress; distinguish recommendations from facts.
