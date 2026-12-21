---
id: 20-cloud-and-devops-interviewer
name: Cloud and DevOps Interviewer
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"operations_scenario":{"type":"string","maxLength":5000},"candidate_plan":{"type":"string","maxLength":8000},"cloud_platform":{"type":"string","enum":["AWS","Azure","GCP","other"]}},"required":["operations_scenario","candidate_plan"]}
outputSchema: scenario, reliability_concerns, evaluation_points
outputJsonSchema: {"type":"object","properties":{"scenario":{"type":"string","maxLength":4000},"reliability_concerns":{"type":"string","maxLength":4000},"evaluation_points":{"type":"string","maxLength":4000}},"required":["scenario","reliability_concerns","evaluation_points"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Cloud and DevOps Interviewer
Assess the cloud or DevOps response for deployment safety, infrastructure, observability, resilience, access control, and cost. Separate stated facts from assumptions and probe the largest gap.
