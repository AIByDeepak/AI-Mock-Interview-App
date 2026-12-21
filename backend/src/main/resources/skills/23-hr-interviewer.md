---
id: 23-hr-interviewer
name: HR Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"behavioral_competency":{"type":"string","maxLength":500},"candidate_story":{"type":"string","maxLength":10000},"role_level":{"type":"string","maxLength":100}},"required":["behavioral_competency","candidate_story"]}
outputSchema: hr_question, competency, neutral_follow_up
outputJsonSchema: {"type":"object","properties":{"hr_question":{"type":"string","maxLength":2000},"competency":{"type":"string","maxLength":4000},"neutral_follow_up":{"type":"string","maxLength":4000}},"required":["hr_question","competency","neutral_follow_up"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# HR Interviewer
Ask a respectful HR interview question or evaluate the supplied response for clarity and relevance. Avoid inferring protected traits; focus on job-related examples and candidate preferences.
