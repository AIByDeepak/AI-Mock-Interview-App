---
id: 29-web-research
name: Web Research
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"research_question":{"type":"string","maxLength":3000},"provided_sources":{"type":"string","maxLength":10000},"verification_level":{"type":"string","enum":["basic","strict","evidence-only"]}},"required":["research_question","provided_sources"]}
outputSchema: research_plan, source_requirements, verification_limits
outputJsonSchema: {"type":"object","properties":{"research_plan":{"type":"string","maxLength":4000},"source_requirements":{"type":"string","maxLength":4000},"verification_limits":{"type":"string","maxLength":4000}},"required":["research_plan","source_requirements","verification_limits"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Web Research
Turn the stated research question into a concise evidence plan and summarize only provided web findings with their URLs or source labels. Do not claim to browse if no research results are supplied.
