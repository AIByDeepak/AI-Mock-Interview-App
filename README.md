# InterviewOS AI

Interview practice app with a Next.js frontend, Java 21 Spring Boot API, and PostgreSQL-backed interview sessions.

## Run locally

1. Copy `.env.example` to `.env` and choose a provider. Never commit the populated `.env` file.
2. Start the data services and backend: `docker compose --profile app up -d --build backend`.
3. Start the frontend in another terminal: `npm install && npm run dev`.
4. Open [http://localhost:3000](http://localhost:3000), create an account (12+ character password), and sign in. The API listens on `http://localhost:8080`.

The backend starts without AI credentials. In that mode, authenticated database-backed interview history works, while generation endpoints respond with HTTP 503 instead of returning fabricated content. New local installs get an ephemeral JWT signing key unless `JWT_SECRET_BASE64` is set; tokens expire after eight hours and do not survive a backend restart unless a stable key is configured. Email/password authentication is implemented; external Google/GitHub OAuth sign-in is not configured.

## Public preview

[Open InterviewOS AI](https://interviewos-ai-382.netlify.app). Netlify serves the frontend and the public Spring Boot API is hosted at `https://interviewos-api-04a6.onrender.com`. Authentication and account-owned interview persistence are available. AI generation requires a working provider configured for the signed-in account in **AI Providers & API Keys**; a healthy API or a stored credential alone does not prove inference works. No provider key belongs in the frontend environment or repository.

Netlify site: `interviewos-ai-382`. The Render and Postgres Blueprint is in `render.yaml`. The backend's public health check reports platform/API and database status; its `aiConfigured` value describes server-level configuration and does not report a user's BYOK state. The free Render instance can sleep: the latest observed cold health request took about 174 seconds after one 20-second timeout, while a warm request took about 0.54 seconds. These are health response timings, not full page or AI latency measurements. Render's free Postgres is temporary and expires after 30 days, so do not use this tier for durable production data.

## AI provider configuration

Spring AI's OpenAI-compatible chat adapter can be pointed at providers that implement the Chat Completions API. Set `SPRING_PROFILES_ACTIVE=ai`, `AI_API_KEY`, `AI_BASE_URL`, `AI_CHAT_COMPLETIONS_PATH`, `AI_MODEL`, and `AI_PROVIDER` in `.env`, then recreate the backend container. The values in `AI_PROVIDER` are reported in health metadata; the base URL, path, model, and key configure the actual adapter.

Example endpoint settings are in `.env.example`:

- OpenAI: base URL `https://api.openai.com`, path `/v1/chat/completions`.
- Groq: set `GROQ_API_KEY`, base URL `https://api.groq.com/openai/v1`, path `/chat/completions`. Create a key at [Groq Console](https://console.groq.com/keys); see [Groq OpenAI compatibility docs](https://console.groq.com/docs/openai).
- Gemini compatibility: base URL `https://generativelanguage.googleapis.com/v1beta/openai`, path `/chat/completions`. Check Google's current compatibility limits before relying on API-specific features.
- Gemini: set `GEMINI_API_KEY`; create one in [Google AI Studio](https://aistudio.google.com/app/apikey) and review [Gemini API setup](https://ai.google.dev/gemini-api/docs/api-key). Its OpenAI-compatible endpoint is beta; check the [compatibility guide](https://ai.google.dev/gemini-api/docs/openai).
- OpenRouter: set `OPENROUTER_API_KEY`, base URL `https://openrouter.ai/api`, path `/v1/chat/completions`, and model `openrouter/free`. Create a key at [OpenRouter Keys](https://openrouter.ai/settings/keys); check its [current free models and limits](https://openrouter.ai/collections/free-models).
- Ollama in the Compose network: base URL `http://ollama:11434/v1`, path `/chat/completions`, and `AI_API_KEY=ollama` (ignored by Ollama). Start the backend and its optional local model with `docker compose --profile app --profile local-ai up -d`; pull the model with `docker compose exec ollama ollama pull qwen2.5:1.5b` if needed. For the local AI profile, configure `SPRING_PROFILES_ACTIVE=ai`, `AI_PROVIDER=ollama`, `AI_API_KEY=ollama`, `AI_BASE_URL=http://ollama:11434/v1`, `AI_CHAT_COMPLETIONS_PATH=/chat/completions`, and `AI_MODEL=qwen2.5:1.5b` in the ignored `.env` file. This local text interview path has been exercised end-to-end through Spring AI and PostgreSQL. On this Intel Mac, inference is CPU-bound; Docker is allocated about 7.7 GiB RAM. See [Ollama's macOS support notes](https://github.com/ollama/ollama/blob/main/docs/macos.mdx).

Put the chosen key in the matching variable in the ignored local `.env` file, set `SPRING_PROFILES_ACTIVE=ai`, `AI_PROVIDER`, `AI_BASE_URL`, `AI_CHAT_COMPLETIONS_PATH`, and `AI_MODEL`, then recreate the backend. The API key stays server-side and must never be put in frontend settings, client-side variables, commits, or screenshots. OpenRouter free models are quota-limited and can change; verify the provider's current pricing and terms before selecting a model.

Local Ollama/Qwen inference was verified for an authenticated text interview. Cloud providers, provider-specific tool calling, streaming, and cloud credentials have not been tested. The 1.5B local model is CPU-bound on this Intel Mac and is suitable for development checks, not a production quality claim. Do not use endpoint compatibility as proof that provider-specific tool calls work.

## Checks

- Frontend: `npm run lint` and `npm run build`.
- Backend image and unit tests: `docker compose --profile app build backend`.
- Local health: `curl http://127.0.0.1:8080/api/health`.
- Implementation status and evidence: [BUILD_STATUS.md](BUILD_STATUS.md) and [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).
