**[🇷🇺 Русский](../../ru/features/ai-agent.md) · [🇺🇦 Українська](../../uk/features/ai-agent.md) · [🇬🇧 English](ai-agent.md)**

# Autonomous AI Agent & Living AI Journal

**0xDash** ships with an integrated OSINT AI analyst powered by the dedicated Python microservice `services/ai-agent` (FastAPI) and the NestJS gateway `apps/api/src/modules/ai`.

## Key Capabilities

- **Autonomous Investigation Loop (up to 16 steps)**: runs 10–12 iterations by default (max 16), formulating hypotheses, invoking board enrichment tools, correlating results, and returning a structured brief with **1-click `nextSteps`**.
- **Context Pinning (`В AI` / Pin to AI)**: pin any entity, cluster, or note directly into the AI chat context.
- **Living AI Journal (`ai-report`)**: appends every new AI iteration with timestamps into a single draggable, resizable, collapsible Markdown journal card on the whiteboard.
- **Gemini / Ollama + BM25 RAG**: supports Google Gemini (with automatic 3-attempt retry/backoff on transient `503`/`429`), local Ollama, and Cyrillic-aware BM25 RAG.

## Configuration (`.env` or `/settings`)

| Env variable | Description |
|---|---|
| `AI_AGENT_URL` | Internal FastAPI agent URL (`http://ai-agent:8001` in Docker) |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Default Gemini model (`gemini-2.5-flash`) |
| `OLLAMA_BASE_URL` | Local Ollama server URL (optional) |
| `OLLAMA_MODEL` | Local Ollama model name (optional) |
