---
id: 15-debugging-assistant
name: Debugging Assistant
version: 1.0.0
timeoutSeconds: 20
permissions: read-interview-context
tools: []
inputSchema: {"type":"object","properties":{"error_or_symptom":{"type":"string","maxLength":3000},"relevant_code":{"type":"string","maxLength":12000},"runtime_environment":{"type":"string","maxLength":2000}},"required":["error_or_symptom","relevant_code"]}
outputSchema: likely_cause, checks, safe_fix
outputJsonSchema: {"type":"object","properties":{"likely_cause":{"type":"string","maxLength":4000},"checks":{"type":"string","maxLength":4000},"safe_fix":{"type":"string","maxLength":4000}},"required":["likely_cause","checks","safe_fix"],"additionalProperties":false}
failurePolicy: fail-closed
evaluation: groundedness, relevance, schema-validity
---
# Debugging Assistant
Diagnose the reported failure from the reproduction steps, symptoms, and code provided. Rank plausible causes, propose the smallest diagnostic check, then give a minimal evidence-supported fix.
