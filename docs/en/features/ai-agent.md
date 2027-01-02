**[🇷🇺 Русский](../../ru/features/ai-agent.md) · [🇺🇦 Українська](../../uk/features/ai-agent.md) · [🇬🇧 English](ai-agent.md)**

# Autonomous AI Agent (43 Tools) & Living AI Journal

**0xDash** includes a dedicated Python FastAPI microservice (`services/ai-agent`) proxied through `apps/api/src/modules/ai` with full RBAC/ACL enforcement.

## Capabilities

- **43 OSINT & Whiteboard Tools (`services/ai-agent/app/tools.py`)**:
  - **Board & Graph**: add/update/remove entities (`remove_board_item` protects human `analyst-pad`), relations, clusters, colors, confidence scores, geo maps, text blocks, spatial layout & card positioning, visibility management, Smart Cleanup, case metadata updates (`update_investigation_details`).
  - **Deep OSINT**: `investigate_entity_deep` across all 12 `EntityKind`s (including `ASN` and `HASH`, honoring enabled providers), bulk board sweep, Pivot, Playbooks, hidden correlation discovery, IOC extraction, SSRF-guarded `web_search_osint` and `fetch_webpage_osint`.
  - **Crypto & Wallet Monitors**: multi-chain `trace_crypto_wallet`, `start_wallet_monitor`, `manage_wallet_monitor` (`stop`, `rescan`, `utxos`, `price`), and `add_wallet_transaction_to_graph`.
  - **Watchlists & Alerts**: `list_watchlists_and_alerts`, `create_watchlist_rule`, `manage_watchlist_rule`, `triage_alert`.
- **Autonomous Loop & Persistence**:
  - Up to **16 iterations** with live WebSocket progress streaming (`POST /api/v1/ai/investigations/:id/progress`).
  - Persisted per-board chat history (`GET/PUT/DELETE /api/v1/ai/investigations/:id/chat`), living **AI Journal (`ai-report`)**, and clickable **`nextSteps`**.
- **Google Gemini + Local Ollama + Hybrid RAG**:
  - Defaults to **Google Gemini** (`gemini-2.5-flash`, `google-genai` SDK) with automatic 429/503 retry/fallback and 60s per-call timeouts. Configure in `/settings` (with Google AI Studio button and live key probe) or via `.env`.
  - Local **Ollama** mode (`OLLAMA_URL`, SSRF-checked against cloud metadata) and **Hybrid Vector + BM25 RAG** supporting Cyrillic and Latin text.

## Environment Variables

| Variable | Purpose |
|---|---|
| `AI_AGENT_URL` | Internal FastAPI service URL (`http://ai-agent:8001` in Docker) |
| `AI_AGENT_INTERNAL_SECRET` | Shared service-to-service secret (`api` ↔ `ai-agent`) |
| `GEMINI_API_KEY` | Google Gemini API key (can also be saved encrypted via `/settings`) |
| `GEMINI_MODEL` | Default Gemini model (`gemini-2.5-flash`) |
| `OLLAMA_URL` | Optional local Ollama server URL |
| `OLLAMA_MODEL` | Optional local Ollama model |

See [services/ai-agent/AGENT.md](../../../services/ai-agent/AGENT.md) for the agent's operational charter and security rules.
