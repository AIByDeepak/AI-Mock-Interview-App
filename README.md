# InterviewOS AI

Interview practice app with a Next.js frontend, Java 21 Spring Boot API, and PostgreSQL-backed interview sessions.

## Run locally

1. Copy `.env.example` to `.env` and choose a provider. Never commit the populated `.env` file.
2. Start the data services and backend: `docker compose --profile app up -d --build backend`.
3. Start the frontend in another terminal: `npm install && npm run dev`.
4. Open [http://localhost:3000](http://localhost:3000), create an account (12+ character password), and sign in. The API listens on `http://localhost:8080`.

The backend starts without AI credentials. In that mode, authenticated database-backed interview history works, while generation endpoints respond with HTTP 503 instead of returning fabricated content. New local installs get an ephemeral JWT signing key unless `JWT_SECRET_BASE64` is set; tokens expire after eight hours and do not survive a backend restart unless a stable key is configured. Email/password authentication is implemented; external Google/GitHub OAuth sign-in is not configured.

## AI provider configuration

Spring AI's OpenAI-compatible chat adapter can be pointed at providers that implement the Chat Completions API. Set `SPRING_PROFILES_ACTIVE=ai`, `AI_API_KEY`, `AI_BASE_URL`, `AI_CHAT_COMPLETIONS_PATH`, `AI_MODEL`, and `AI_PROVIDER` in `.env`, then recreate the backend container. The values in `AI_PROVIDER` are reported in health metadata; the base URL, path, model, and key configure the actual adapter.

Example endpoint settings are in `.env.example`:

- OpenAI: base URL `https://api.openai.com`, path `/v1/chat/completions`.
- Groq: base URL `https://api.groq.com/openai/v1`, path `/chat/completions`.
- Gemini compatibility: base URL `https://generativelanguage.googleapis.com/v1beta/openai`, path `/chat/completions`. Check Google's current compatibility limits before relying on API-specific features.
- Ollama in the Compose network: base URL `http://ollama:11434/v1`, path `/chat/completions`, and `AI_API_KEY=ollama` (ignored by Ollama). Start its optional service with `docker compose --profile local-ai up -d ollama` and pull a model with `docker compose exec ollama ollama pull qwen3:0.6b`.

Provider requests have not been exercised against a live cloud credential or downloaded Ollama model in this checkout. Do not use the listed compatible endpoints as proof that provider-specific features such as tool calls are supported.

## Checks

- Frontend: `npm run lint` and `npm run build`.
- Backend image and unit tests: `docker compose --profile app build backend`.
- Local health: `curl http://127.0.0.1:8080/api/health`.
- Implementation status and evidence: [BUILD_STATUS.md](BUILD_STATUS.md) and [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).
