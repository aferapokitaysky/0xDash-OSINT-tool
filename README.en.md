<p align="center">
  <img src="docs/assets/banner-0xdash.jpg" alt="0xDash — OSINT Workspace" width="100%">
</p>

# 0xDash

**[Русский](README.md) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

**0xDash** is a modular OSINT investigation platform and infinite interactive whiteboard featuring **53 OSINT providers**, built-in **Wappalyzer-compatible tech stack fingerprinting with official logos**, an autonomous **43-tool AI agent (Google Gemini / Ollama + Hybrid RAG)**, multi-chain crypto tracing & wallet monitoring (including UTXO graphs), Figma-style magnetic smart alignment guides, 2D/3D maps and 3D relationship graphs, EXIF/PDF/Office file analysis, Watchlists, and Markdown / PDF / STIX 2.1 export.

## Documentation ([`docs/en/`](docs/en/README.md))

| Section | Description |
|---|---|
| [Documentation Index (RU / UK / EN)](docs/README.md) | Full trilingual documentation map |
| [System architecture](docs/en/architecture/overview.md) | Monorepo structure, stack (Next.js + NestJS + FastAPI AI Agent), 7 Docker services and data flows |
| [Security and testing](docs/en/architecture/security-and-testing.md) | JWT/2FA/RBAC, AES-256-GCM settings encryption, SSRF/ReDoS guards, 195 unit tests & E2E |
| [Whiteboard guide](docs/en/features/whiteboard.md) | Canvas controls, magnetic alignment guides, Wappalyzer stack logos, Clean Graph, clusters, 2D/3D maps and export |
| [Autonomous AI Agent](docs/en/features/ai-agent.md) | Gemini / Ollama, 43 OSINT tools, autonomous investigations (up to 16 steps), Hybrid RAG, persisted chat |
| [Crypto Analytics & Watchlists](docs/en/features/crypto-and-watchlists.md) | Multi-chain tracing (1–3 hops), `+1 hop`, wallet monitors, UTXO graphs, DeFiLlama pricing and alerts |
| [OSINT provider catalog (53)](docs/en/providers/catalog.md) | All 53 providers by category + Plugin SDK |
| [REST API reference](docs/en/api/reference.md) | All NestJS endpoints and RBAC permissions |
| [AI agent charter](services/ai-agent/AGENT.md) | Agent methodology and security rules |

### Key features

- **Infinite OSINT board, magnetic alignment & Clean Graph** — Figma-style Center X/Y, edge, and equal-spacing snap guides (`186` ↔ `186`, hold `Alt` to bypass) + multi-select Align & Distribute menu; Unified Report Hub with `★ Summary` + per-provider tabs; clusters with branch color inheritance; living AI journal + personal analyst notepad; interactive 3D graph; entity registry (`/entities`) with orphan cleanup and full printable PDF dossiers (`/entities/[id]`).
- **Wappalyzer-compatible Tech Stack & Logos** — `web-tech-trackers` detects **100+ technologies** across HTTP headers, cookies, `<meta>`, `<script>`, HTML, and same-origin CSR SPA entry JS bundles, rendering official brand logos, versions, and 10 categories inside `INFO · Stack` cards, the inspector drawer, and summary reports.
- **53 OSINT providers (44+ free out of the box)** — DNS, WHOIS, RDAP, Shodan InternetDB, GeoIP/ASN, BGP/RIPEstat, BGPView/PeeringDB, TCP Port Scan, VPN/Proxy/Tor/Hosting, 8× DNSBL, SSL/TLS, Reverse IP/OTX, HTTP Security Headers, Wappalyzer Tech Stack + Reverse Analytics trackers, `crt.sh` (+ history), Passive Subdomains, Wayback (+ diff & URLs), `robots.txt`/`security.txt`/OIDC, Favicon `mmh3`, Typosquatting (`dnstwist`), JS Endpoint & Cloud Bucket Miner, Threat Intel (`urlscan.io` + `URLhaus`), MalwareBazaar/ThreatFox, NVD/CISA KEV, Hudson Rock, XposedOrNot, 46-platform Username OSINT, Telegram Public Channels, GitHub Commit Emails, Email Intel, PGP Keyserver, Phone Intel (E.164), Person Public Intel, Multi-Chain Crypto Explorer + Smart Contract check + ENS, GLEIF LEI, OpenSanctions, SEC EDGAR, plus optional keyed/CLI integrations configured in `/settings` (VirusTotal, AbuseIPDB, HIBP, Etherscan, Dune, Chainabuse, Sherlock, Holehe).
- **Autonomous AI Agent (`services/ai-agent`, 43 tools)** — Powered by **Google Gemini** (`gemini-2.5-flash` default, live key probe & Google AI Studio integration in `/settings`, automatic 429/503 retry & fallback) or local **Ollama**, with Hybrid Vector + BM25 RAG, live WebSocket progress, and persisted per-board chat history.
- **Geographic analysis, file OSINT & export** — dark OpenFreeMap `2D | 3D` cards, case-wide route map with Haversine distance calculator, drag-and-drop JPEG/PNG/PDF/DOCX/XLSX/PPTX metadata & EXIF GPS extraction, and export to Markdown (`.md`), HTML/PDF, STIX 2.1 (`.json`), SVG, and JSON.

Checks run strictly on analyst demand. Adding a card does not trigger hidden background scans.

## Stack

| Layer | Technologies |
|---|---|
| Frontend (`apps/web`) | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, TanStack Query, MapLibre GL, Lucide |
| Backend (`apps/api`) | NestJS, TypeScript, Prisma ORM, BullMQ, Zod, Passport JWT, Swagger |
| AI Agent (`services/ai-agent`) | Python 3.12, FastAPI, Google Gemini (`google-genai`) / Ollama, Hybrid Vector + BM25 RAG |
| Shared (`packages/*`) | `@osint/types` (DTOs and schemas), `@osint/plugin-sdk` (`BaseProvider`, rate limits, SSRF guards) |
| Infrastructure | PostgreSQL 16, Redis 7, OpenSearch 2, Nginx, Docker Compose (7 containers) |

## Run with Docker

Docker Desktop or Docker Engine with Compose is required.

```bash
cp .env.example .env
# Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET in .env.
# Adjust POSTGRES_PORT, REDIS_PORT and NGINX_PORT if needed.
docker compose up -d --build
```

- **Web UI (Nginx)**: `http://localhost:8080` (or `${NGINX_PORT}`)
- **Next.js directly**: `http://127.0.0.1:3000`
- **API health**: `http://127.0.0.1:4000/api/v1/health`
- **AI Agent health**: `http://127.0.0.1:8001/health`
- **Swagger UI**: `http://localhost:8080/docs` (in dev or with `ENABLE_SWAGGER=true`)

Default account on first startup: `admin@osint.local` / `Admin123!osint` (configure via `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`; set `SEED_ADMIN_ENABLED=false` in production).

## Automated Tests

```bash
# All API & Web unit tests (Node native test runner, 165 tests)
node --experimental-strip-types --test $(find apps -name "*.test.mjs")

# Python AI Agent unit tests (30 tests)
PYTHONPATH=services/ai-agent python -m unittest services/ai-agent/tests/test_rag_and_tools.py -v

# End-to-end tests against the running Docker stack
node scripts/e2e-test.mjs
```
