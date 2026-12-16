# InterviewOS AI requirement traceability

This matrix consolidates both Master Build Prompts, the follow-up implementation requests, and the UI reference requirements. A dependency, manifest, label, static page, or placeholder class does not count as a working capability.

**Status:** Verified = exercised in the current build; Partial = functional slice with significant gaps; Pending = not implemented or not verified.

| ID | Requested capability | Evidence and current boundary | Status |
|---|---|---|---|
| UI-01 | Premium Next.js, React, TypeScript responsive application | App Router dashboard, responsive styling, modal, searchable modes, interview text room | Partial |
| UI-02 | Actual Three.js / React Three Fiber 3D experience | CSS orb/orbits only; no R3F scene | Pending |
| UI-03 | Every page from UI reference (overview, modes, setup, room, resume, coding, HLD/LLD, AI insights, reports, job/company, learning, history, admin) | Overview, mode picker, text room, functional saved-session History/transcripts, placeholder career/insight/learning screens; coding/design/admin and several pages absent | Partial |
| UI-04 | Browser testing, accessibility, mobile QA, visual refinements | Desktop browser confirmed API status and session rows; no automated browser, accessibility or mobile test | Partial |
| INT-01 | 30+ interview modes | API reports 30; frontend fetches list and lets users select modes; labels do not imply specialized interview logic | Partial |
| INT-02 | Adaptive multi-turn interviews | Answer is persisted and sent to Spring AI endpoint; no credentials configured and mode-specific adaptation not implemented | Partial |
| INT-03 | Hiring manager, HR, behavioral, technical and company-specific interviewers | Catalog entries only; no distinct working personas | Pending |
| INT-04 | DSA coding workspace and safe code execution | No code editor, isolated runner, test cases or evaluation | Pending |
| INT-05 | HLD and LLD design workspaces | Mode labels only; no diagram/editor workflows | Pending |
| INT-06 | Live voice with LiveKit/WebRTC, Whisper/STT, TTS and interruption support | Text-only interview room; no voice provider or LiveKit integration | Pending |
| CAREER-01 | Resume optimization against a job description | Resume Studio form calls a Spring AI endpoint with evidence-grounding rules and input limits; no provider key so successful inference is unverified | Partial |
| CAREER-02 | Resume PDF/DOCX import and export | Not implemented | Pending |
| CAREER-03 | Company research and web search | Not implemented | Pending |
| CAREER-04 | Personalized learning plans and performance reports | Placeholder UI only; no recommendation or report pipeline | Pending |
| AI-01 | Spring AI plus real OpenAI/Groq/Gemini/Ollama providers | Spring AI OpenAI-compatible chat adapter accepts configurable base URL, completions path, model, and key; OpenAI/Groq/Gemini/Ollama endpoint recipes are documented. The `ai` profile starts and exposes the chat client in a no-network smoke test. No provider inference was run; no credential or Ollama model is configured locally. | Partial |
| AI-02 | 50 specialized skills, each executable and tested | 50 discoverable manifests and one shared provider-gated Spring AI execution path; registry tests verify unique manifest ids and safe no-key behavior; live inference is not configured | Partial |
| AI-03 | Agentic/multi-agent AI, LangGraph4j, function/tool calling and MCP | Not implemented | Pending |
| AI-04 | Advanced, hybrid and agentic RAG; BGE-M3, Qdrant, reranking, source citations | Qdrant service is available only; no ingestion/retrieval/embedding/reranker/citations | Pending |
| AI-05 | AI memory, reasoning, personalization, guardrails, evaluation and scores | No memory/scoring/evaluation; scores are truthfully shown unavailable | Pending |
| AI-06 | Provider fallback, streaming, retries, rate limiting, cost and AI observability | Not implemented | Pending |
| DATA-01 | PostgreSQL persistence for sessions and turns | Flyway migration applied; create/list sessions and create/list turns passed HTTP smoke checks | Verified |
| DATA-02 | Redis, Kafka, Qdrant integration | Local containers run; application-level Redis/Kafka/Qdrant use not implemented | Partial |
| SEC-01 | Authentication, JWT, OAuth2, RBAC, ownership and tenant boundaries | No security implementation; local session endpoints are unauthenticated | Pending |
| INFRA-01 | Java 21 / Spring Boot container build and health | Docker Maven/Temurin build passed; health endpoint returns UP | Verified |
| INFRA-02 | Docker Compose Postgres, Redis, Qdrant and Kafka | Services available in local Compose stack | Verified |
| INFRA-03 | Kubernetes, CI/CD, monitoring and production operations | Not implemented | Pending |
| KB-01 | Question schema, validated corpus and ingestion targeting 100,000+ | No corpus or ingestion pipeline; scale target is not delivered | Pending |
| SCALE-01 | Architecture for 100,000+ registered users | Not load-tested or production-hardened | Pending |
| TEST-01 | Frontend lint and production build | Latest `npm run lint` and `npm run build` passed | Verified |
| TEST-02 | Backend unit/integration/security test suites | Two skill-registry JUnit tests pass; API persistence/validation has manual HTTP smoke coverage; full integration/security suites remain absent | Partial |
| TEST-03 | Frontend-backend and browser E2E testing | Browser confirmed API Connected, saved sessions and a loaded transcript; no automated E2E suite | Partial |
| DELIVERY-01 | Authorized GitHub access and milestone pushes | GitHub CLI authorized as AIByDeepak with ADMIN permission; session/database/dashboard, History/transcript, Resume Studio commits `3d0b211bb23fd7be54d81a232cb77e89a7755bb7`, `4bb56d493c0611efb162e363cfb996bf8ef5bb0f`, `a301f1dc24d502e7484c766de33647c1774d5648`, and its status update `f8775b754d9334152f278ce609732b0dc18c6eff` are visible on `main`. Provider configuration milestone is pending verification and push. | Verified |
