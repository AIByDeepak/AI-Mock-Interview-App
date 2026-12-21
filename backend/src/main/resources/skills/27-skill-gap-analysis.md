---
id: 27-skill-gap-analysis
name: Skill Gap Analysis
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"required_skills":{"type":"string","maxLength":5000},"candidate_evidence":{"type":"string","maxLength":10000},"target_timeline_weeks":{"type":"number","minimum":1,"maximum":104}},"required":["required_skills","candidate_evidence"]}
outputSchema: demonstrated_skills, gaps, practice_actions
outputJsonSchema: {"type":"object","properties":{"demonstrated_skills":{"type":"string","maxLength":4000},"gaps":{"type":"string","maxLength":4000},"practice_actions":{"type":"string","maxLength":4000}},"required":["demonstrated_skills","gaps","practice_actions"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Skill Gap Analysis
Compare the supplied resume evidence against the stated role requirements. For each gap, cite the requirement and available evidence, then suggest a truthful learning or evidence-gathering action.
