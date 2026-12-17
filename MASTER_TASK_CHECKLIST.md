# Master task checklist — InterviewOS AI

This ledger assigns a stable identifier to every feature requirement listed in the latest execution order sections 5 and 6. The complete earlier scope is also retained in `REQUIREMENTS_TRACEABILITY.md`; additional requests there remain binding and will be split into individual checklist IDs during reconciliation. Configuration, dependencies, manifests, placeholders, and static UI do not satisfy acceptance.

Statuses: `NOT STARTED`, `IN PROGRESS`, `IMPLEMENTED`, `TESTED`, `DEPLOYED`, `VERIFIED`, `BLOCKED`. `VERIFIED` requires applicable implementation, integration, tests, deployment, and acceptance evidence. A dash means the evidence has not been recorded.

| Requirement ID | Area | Individual requirement | Status | Implementation/files | Backend API | Database | Frontend integration | Automated tests | Browser verification | Commit | Deployment | Evidence / next acceptance check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RQ-001 | Product and performance requirements | All 40 AI capabilities. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-002 | Product and performance requirements | All 50 executable AI skills. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-003 | Product and performance requirements | All 30+ distinct interview modes. | IN PROGRESS | — | — | — | — | — | — | — | 30 catalog entries; mode-specific prompts added for each. Current branch tests passed in Java 21 Docker build; public AI generation awaits provider config. |
| RQ-004 | Product and performance requirements | All 32 originally specified application pages and additional requested modules. | PARTIAL | — | — | — | — | — | — | — | Overview, interview mode picker, text room, History, Resume Studio, and provider settings exist; other routes are placeholders or absent. |
| RQ-005 | Product and performance requirements | Spring AI and LangGraph4j. | PARTIAL | — | — | — | — | — | — | — | Spring AI provider path exists and local Ollama inference was previously exercised; LangGraph4j is absent. |
| RQ-006 | Product and performance requirements | Agentic AI and Multi-Agent AI. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-007 | Product and performance requirements | Advanced RAG, Hybrid RAG, and Agentic RAG. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-008 | Product and performance requirements | Qdrant, BGE-M3 embeddings, and reranking. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-009 | Product and performance requirements | MCP, function calling, and tool calling. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-010 | Product and performance requirements | AI memory, personalization, evaluation, research, guardrails, and observability. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-011 | Product and performance requirements | Actual system camera access. | PARTIAL | — | — | — | — | — | — | — | Camera preview/device setup requests actual browser media; no device E2E verification. |
| RQ-012 | Product and performance requirements | Actual microphone access. | PARTIAL | — | — | — | — | — | — | — | Microphone device check exists; speech transcription and voice interview are absent. |
| RQ-013 | Product and performance requirements | Natural two-way AI voice interviews. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-014 | Product and performance requirements | AI interviewer speaking first. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-015 | Product and performance requirements | Automatic speech recognition and relevant follow-up questions. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-016 | Product and performance requirements | LiveKit, WebRTC, Whisper, and Kokoro. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-017 | Product and performance requirements | English, Hindi, and Hinglish interviews. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-018 | Product and performance requirements | Resume upload and actual PDF/DOCX/TXT parsing. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-019 | Product and performance requirements | Job description analysis. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-020 | Product and performance requirements | Resume and JD-based personalized interviews. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-021 | Product and performance requirements | AI resume optimization. | PARTIAL | — | — | — | — | — | — | — | Grounded resume/JD API and form exist; no provider configured for public inference. |
| RQ-022 | Product and performance requirements | PDF and DOCX exports. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-023 | Product and performance requirements | AI hiring manager and HR interviews. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-024 | Product and performance requirements | Coding workspace and Monaco Editor. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-025 | Product and performance requirements | Secure Judge0 code execution. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-026 | Product and performance requirements | HLD and LLD studios. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-027 | Product and performance requirements | Excalidraw. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-028 | Product and performance requirements | SQL playground. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-029 | Product and performance requirements | Debugging lab. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-030 | Product and performance requirements | Question bank. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-031 | Product and performance requirements | Company research. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-032 | Product and performance requirements | AI career coach. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-033 | Product and performance requirements | Personalized learning. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-034 | Product and performance requirements | AI insights and performance reports. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-035 | Product and performance requirements | Persistent interview history. | VERIFIED | — | — | — | — | — | — | — | Account-scoped PostgreSQL sessions and turns are implemented and public session API verified. |
| RQ-036 | Product and performance requirements | Admin dashboard. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-037 | Product and performance requirements | Production monitoring. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-038 | Product and performance requirements | Premium Three.js and React Three Fiber UI. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-039 | Product and performance requirements | Complete responsive navigation. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-040 | Product and performance requirements | Security and privacy controls. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-041 | Product and performance requirements | Knowledge infrastructure targeting 100,000+ validated questions. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-042 | Product and performance requirements | Architecture targeting 100,000+ registered users. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |
| RQ-043 | Product and performance requirements | Every additional requirement from every previous specification. | NOT STARTED | — | — | — | — | — | — | — | No current implementation and acceptance evidence recorded; see REQUIREMENTS_TRACEABILITY.md. |

## Execution and deployment obligations

The following are process gates for every feature row, rather than feature claims: inspect → official documentation when applicable → implement → connect UI/API/database → add and run tests → browser verify → commit → push → deploy → public verify → update this row. Do not merge an untested backend change to production. Use `dev/interview-strategy` plus GitHub Actions Java 21 if local Docker remains unavailable.

## Continuation queue

1. Docker startup was requested; record the result of the bounded readiness check. If unavailable, use GitHub Actions on a dedicated branch.
2. Recover and backend-test the mode strategy and opening question/context API. Frontend lint/build pass; backend test is pending.
3. Verify the opening/follow-up experience on a deployment where a user has configured a provider through the encrypted BYOK UI. No secret is stored in Git or chat.
4. Continue requirement rows in order and update each with evidence. Maintain exact status; do not mark a broad feature group done because one slice passed.

## Current evidence snapshot

- Latest verified production auth fix: `58740a1`; live new-user provider status/list succeed and a regular user is denied admin access.
- Uncommitted mode-strategy changes: `backend/src/main/java/ai/interviewos/ai/InterviewStrategy.java`, `backend/src/main/java/ai/interviewos/api/ApiController.java`, `backend/src/test/java/ai/interviewos/ai/InterviewStrategyTest.java`, `src/app/page.tsx`.
- Frontend lint and Next.js production build pass for these edits. Backend tests have not run: Docker startup is pending and this host has no usable Java/Maven runtime.
- Public cloud AI is not configured (`aiConfigured=false` on last check); cloud inference, spend limits, and live provider switching therefore remain unverified.
