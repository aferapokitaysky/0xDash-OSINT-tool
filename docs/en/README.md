**[🇷🇺 Русский](../ru/README.md) · [🇺🇦 Українська](../uk/README.md) · [🇬🇧 English](README.md)**

# 0xDash Documentation (English)

## Architecture & Security (`architecture/`)
- [System Architecture](architecture/overview.md) — monorepo layout, tech stack (Next.js + NestJS + FastAPI AI Agent), 7 Docker services, enrichment lifecycle.
- [Security & Testing](architecture/security-and-testing.md) — JWT/2FA/RBAC, SSRF protection, zip-bomb guards, unit & E2E tests.

## Features & Modules (`features/`)
- [0xDash Interactive Whiteboard](features/whiteboard.md) — Clean Graph Mode, Unified Tabbed Report Hubs, cluster color inheritance, entity inspector, living AI journal, analyst notes, 2D/3D maps & 3D graph.
- [Autonomous AI Agent & AI Journal](features/ai-agent.md) — Gemini / Ollama, autonomous investigations (up to 16 steps), BM25 RAG, context pinning.
- [Crypto Analytics, Tracking & Watchlists](features/crypto-and-watchlists.md) — multi-chain transfer tracing (1–3 hops), `+1 hop`, exchange/mixer detection, wallet monitors & alerts.

## OSINT Providers (`providers/`)
- [OSINT Providers Catalog (48 modules)](providers/catalog.md) — all providers grouped by category and custom plugin SDK guide.

## API (`api/`)
- [REST API Reference](api/reference.md) — all 12 NestJS controllers (`/api/v1`).
