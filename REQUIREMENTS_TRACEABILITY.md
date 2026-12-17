# InterviewOS AI requirement traceability

This matrix consolidates both Master Build Prompts, the follow-up implementation requests, the newly pasted full-build prompt, and the UI reference requirements. A dependency, manifest, label, static page, or placeholder class does not count as a working capability.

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
| AI-01 | Spring AI plus real OpenAI/Groq/Gemini/OpenRouter/Ollama providers | Spring AI OpenAI-compatible adapter accepts provider-specific secret env vars, base URL, path and model; current setup/key links are documented. Profile startup was smoke-tested earlier; no cloud credential is present, Ollama's 3.377 GiB image pull stalled at ~1.39 GiB, and no inference was run. | Partial |
| AI-02 | 50 specialized skills, each executable and tested | 50 discoverable manifests and one shared provider-gated Spring AI execution path; registry tests verify unique manifest ids and safe no-key behavior; live inference is not configured | Partial |
| AI-03 | Agentic/multi-agent AI, LangGraph4j, function/tool calling and MCP | Not implemented | Pending |
| AI-04 | Advanced, hybrid and agentic RAG; BGE-M3, Qdrant, reranking, source citations | Qdrant service is available only; no ingestion/retrieval/embedding/reranker/citations | Pending |
| AI-05 | AI memory, reasoning, personalization, guardrails, evaluation and scores | No memory/scoring/evaluation; scores are truthfully shown unavailable | Pending |
| AI-06 | Provider fallback, streaming, retries, rate limiting, cost and AI observability | Not implemented | Pending |
| DATA-01 | PostgreSQL persistence for sessions and turns | Flyway migration applied; create/list sessions and create/list turns passed HTTP smoke checks | Verified |
| DATA-02 | Redis, Kafka, Qdrant integration | Local containers run; application-level Redis/Kafka/Qdrant use not implemented | Partial |
| SEC-01 | Authentication, JWT, OAuth2, RBAC, ownership and tenant boundaries | Spring Security OAuth2 resource server validates HS256 JWTs; email/password registration and login hash passwords with BCrypt; USER/ADMIN claims protect admin routes; sessions and turns are scoped by account. Browser login/sign-up sends bearer tokens. External Google/GitHub OAuth provider login, account recovery/verification, request rate limits, persistent production key management and broader tenant isolation are still absent. | Partial |
| INFRA-01 | Java 21 / Spring Boot container build and health | Docker Maven/Temurin build passed; health endpoint returns UP | Verified |
| INFRA-02 | Docker Compose Postgres, Redis, Qdrant and Kafka | Services available in local Compose stack | Verified |
| INFRA-03 | Kubernetes, CI/CD, monitoring and production operations | Not implemented | Pending |
| KB-01 | Question schema, validated corpus and ingestion targeting 100,000+ | No corpus or ingestion pipeline; scale target is not delivered | Pending |
| SCALE-01 | Architecture for 100,000+ registered users | Not load-tested or production-hardened | Pending |
| TEST-01 | Frontend lint and production build | Latest `npm run lint` and `npm run build` passed | Verified |
| TEST-02 | Backend unit/integration/security test suites | Six JUnit tests pass in Docker Maven/Temurin build, including four auth unit tests. Live HTTP checks confirmed 401 for unauthenticated protected routes, signup/session/turn persistence, 404 for cross-account transcript access, 403 for USER admin access, and structured 503 when AI is unconfigured. Automated controller/security integration suites remain absent | Partial |
| TEST-03 | Frontend-backend and browser E2E testing | Browser confirmed API Connected, saved sessions and a loaded transcript; no automated E2E suite | Partial |
| DELIVERY-01 | Authorized GitHub access and milestone pushes | GitHub CLI authorized as AIByDeepak with ADMIN permission; earlier session/database/dashboard, History/transcript, Resume Studio, provider configuration and authentication commits are on `main`. Auth test follow-up is locally verified and pending delivery | Partial |

## Requirement evidence index

This index adds the implementation paths, API surface, verification evidence, latest commit and concrete remaining work requested by the latest prompt. A path or endpoint by itself is not a claim of completion.

| ID | Files and API endpoints | Test evidence | Latest commit | Remaining work |
|---|---|---|---|---|
| UI-01, UI-03, UI-04 | `src/app/page.tsx`, `src/app/globals.css`; calls `/api/health`, `/api/modes`, `/api/sessions`, `/api/auth/*`, `/api/resume/optimize` | Frontend lint/build passed; browser previously confirmed API, History and Resume Studio; auth screen needs a fresh browser verification | `74d25d8` | Complete all pages, responsive/accessibility/E2E coverage and actual 3D scene; validate authenticated browser journey |
| SEC-01 | `backend/src/main/java/ai/interviewos/security/{SecurityConfiguration,AuthService}.java`, `api/{AuthController,AdminController,ApiController}.java`, `db/migration/V2__users_and_session_ownership.sql`; `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/admin/summary` | Four auth unit tests pass; live signup/token, 401 unauthenticated, 403 USER/admin, and cross-account transcript 404 checks passed; no external OAuth provider test | `74d25d8` pushed; auth unit test follow-up pending | Add controller/security integration tests; configure external OAuth; harden rate limits, key persistence, token storage/revocation, recovery and deployment security |
| DATA-01 | `ApiController.java`, `db/migration/V1__interview_sessions.sql`, `V2__users_and_session_ownership.sql`; `/api/sessions`, `/api/sessions/{id}/turns` | PostgreSQL/Flyway V2 applied; authenticated session and turn writes and account-scoped reads passed HTTP checks | `74d25d8` pushed | Add automated integration tests and broader persistence/validation coverage |
| AI-01 | `backend/src/main/resources/application.yml`, `application-ai.yml`, `compose.yaml`, `.env.example`; `/api/interview/turn`, `/api/skills/{id}/execute`, `/api/resume/optimize` | Default no-key HTTP 503; authenticated local Ollama/Qwen2.5 1.5B interview inference succeeded and persisted in PostgreSQL; cloud providers/tools not tested | `389af553597c821fddb0f954430cc2e5ad9c15ec` | Cloud credentials/provider compatibility, streaming, tool calling, timeout/retry behavior and broader integration tests remain |
| AI-02 | `backend/src/main/resources/skills/*.md`, `skill/SkillRegistry.java`; `/api/skills`, `/api/skills/{id}/execute` | 2 registry JUnit tests cover unique 50-manifest discovery and no-key refusal; one shared Ollama-backed interview path works, but no per-skill inference tests | `e40c5d6` baseline; provider config `9acf7ba` | Implement and test 50 distinct capability schemas/logic and routing |
| AI-03, AI-04, AI-05, AI-06 | Existing Spring AI route and `compose.yaml` service definitions (Qdrant, Redis, Kafka) | No implementation-level workflow, retrieval or observability tests | None | Implement LangGraph4j, agents, tools/MCP, RAG ingestion/retrieval/reranking/citations, memory/evaluation/guardrails and telemetry |
| INT-01, INT-02, INT-03, INT-04, INT-05, INT-06 | Mode catalog and routes in `backend/src/main/java/ai/interviewos/api/ApiController.java`; dashboard/room in `src/app/page.tsx` | 30 modes listing and selected modes tested; generic text follow-up route works with the local model; specialized mode logic and adaptive context remain | Earlier session/data commit `3d0b211bb23fd7be54d81a232cb77e89a7755bb7` | Build all specialized mode logic, adaptive context, coding sandbox, design studios, and voice provider/media chain |
| CAREER-01, CAREER-02, CAREER-03, CAREER-04 | Resume UI in `src/app/page.tsx`; `/api/resume/optimize` | Validation/no-key behavior tested; no successful inference/import/export/browser workflow | Resume commit `a301f1dc24d502e7484c766de33647c1774d5648` | Exercise real grounded analysis; add PDF/DOCX import/export, web research, learning and evidence-backed reports |
| KB-01, SCALE-01 | No validated corpus or load harness; Compose service definitions only | No 100k corpus/load tests or 100k-user evidence | None | Build provenance/dedup/review pipelines, ingestion, tenant-safe retrieval, load/scale tests and measured capacity |
| INFRA-03, DEPLOY-01 | `compose.yaml`, `backend/Dockerfile`; no Netlify/Kubernetes/CI deploy definition yet | Local Docker health only; no public deploy | None | Netlify CLI/auth and preview; separately hosted Java backend; private data services, HTTPS, secrets, CI/CD, Kubernetes, observability and deployment validation. Paid plans require explicit user approval |
| DOC-01 | `README.md`, `BUILD_STATUS.md`, this file; pending `ARCHITECTURE.md`, `SECURITY.md`, `TEST_REPORT.md`, `DEPLOYMENT.md`, `AI_SKILLS.md`, `API_INTEGRATIONS.md`, `CHANGELOG.md` | README and build status are current; full requested documentation set is incomplete | `778ab8176341e6e82215728ee18ef5d36a53f037` | Create remaining docs and actual diagrams/screenshots/test reports without overstating status |

## Prompt-specific scope additions not yet delivered

The newly pasted prompt additionally asks for shadcn/Radix, GSAP, Monaco, Excalidraw, Recharts, TanStack Query, Zustand, React Hook Form/Zod, WebSocket/SSE, MinIO, NGINX, CI/CD, LangGraph4j, OpenRouter/Llama/Qwen, Whisper/Faster-Whisper, Kokoro, BGE-M3/reranker, Tavily, LiveKit, Ragas, Langfuse, question ingestion and validation targeting 100,000 records, deployment to Netlify plus an independent Java host, public production browser checks, screenshots, Emergent MCP assessment, and a full technical documentation set. These are not present or verified yet unless explicitly identified elsewhere above. Netlify and hosting identity/authorization, provider credentials, model downloads and any charges remain real integration constraints; independent local work continues.
