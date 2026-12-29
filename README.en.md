<p align="center">
  <img src="docs/assets/banner-0xdash.jpg" alt="0xDash — OSINT Workspace" width="100%">
</p>

# 0xDash

**[Русский](README.md) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

**0xDash** is a modular platform with an infinite interactive whiteboard for OSINT investigations. It supports relationship graphs, 2D/3D maps, EXIF, PDF and Office metadata analysis, cross-case correlations, and export to Markdown, PDF and STIX 2.1.

## Documentation ([`docs/en/`](docs/en/README.md))

| Section | Description |
|---|---|
| [Documentation Index (RU / UK / EN)](docs/README.md) | Full trilingual documentation map |
| [System architecture](docs/en/architecture/overview.md) | Repository structure, technology stack, 7 Docker services and data flows |
| [Security and testing](docs/en/architecture/security-and-testing.md) | Security controls and automated test commands |
| [Whiteboard guide](docs/en/features/whiteboard.md) | Canvas controls, links, clusters, maps, Pivot and export |
| [Autonomous AI Agent](docs/en/features/ai-agent.md) | Gemini / Ollama, autonomous investigations (up to 16 steps), BM25 RAG |
| [Crypto Analytics & Watchlists](docs/en/features/crypto-and-watchlists.md) | Multi-chain tracing (1–3 hops), `+1 hop`, wallet monitors and alerts |
| [OSINT provider catalog](docs/en/providers/catalog.md) | Providers and how to add your own |
| [REST API reference](docs/en/api/reference.md) | API routes and access permissions |
| [AI agent charter](services/ai-agent/AGENT.md) | Agent methodology and security rules |

### Key features

- **Infinite OSINT board** — entity cards, notes, free drawing, box selection, group dragging, arrows from four handles that create linked cards, undo/redo, a minimap, command palette (`Ctrl+K`) and **Tidy**.
- **21 free OSINT providers without keys** — DNS, WHOIS, RDAP, Shodan InternetDB, GeoIP/ASN, open ports (TCP/Nmap), VPN/Proxy/Tor/Hosting, DNSBL, SSL/TLS, BGP/ASN (RIPEstat), HTTP/Security Headers, screenshots and technology/analytics trackers (`GA`/`GTM`/`Yandex Metrika`/`AdSense`/`FB Pixel`), `crt.sh`, Wayback Machine, `robots.txt`/`security.txt`/OIDC, Email Intel (MX/SPF/DMARC/Gravatar), username OSINT and public GitHub commit emails, Crypto Blockchain Explorer (BTC/ETH/TRON/Solana and counterparty graph), Phone Intel (E.164), and Threat Intel (urlscan.io and URLhaus).
- **Geographic analysis and 2D/3D maps** — dark map cards with `2D | 3D` switching, automatic maps from GeoIP and EXIF GPS, a case-wide map with points and routes, and a Haversine distance calculator with estimated flight and driving times.
- **Files and media** — drag JPEG/PNG/PDF/DOCX/XLSX/PPTX onto the board for SHA-256/MD5, EXIF (camera, software, dates, GPS), PDF/Office metadata and reverse image search links to Google Lens, Yandex Images, TinEye and Bing Visual.
- **Analysis and export** — cross-case matches (`+N cases`), Pivot Playbooks, BFS shortest paths, hub centrality, 3D graphs, board snapshots, bulk IOC extraction, and export to Markdown (`.md`), HTML/PDF, STIX 2.1 (`.json`), SVG and JSON.
- **Organization and profile** — folders and favorites, board renaming/deletion, profile settings, active sessions, 2FA/TOTP and a recovery seed phrase.

Checks run manually. Adding a card does not start a check by itself. The platform is intended for public sources and does not integrate private dumps or bots for accessing stolen databases.

## Stack

| Layer | Technologies |
|---|---|
| Frontend (`apps/web`) | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, TanStack Query, Lucide |
| Backend (`apps/api`) | NestJS, TypeScript, Prisma ORM, BullMQ, Zod, Passport JWT, Swagger |
| Shared (`packages/*`) | `@osint/types` (DTOs and schemas), `@osint/plugin-sdk` (`BaseProvider`, rate limits, retries) |
| Infrastructure | PostgreSQL 16, Redis 7, OpenSearch 2, Nginx, Docker Compose |

## Run with Docker

Docker Desktop or Docker Engine with Compose is required.

```bash
cp .env.example .env
# Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET in .env.
# Adjust POSTGRES_PORT, REDIS_PORT and NGINX_PORT if needed.
docker compose up -d --build
```

The web interface is available at `http://localhost:8080` or the configured `NGINX_PORT`. Next.js is available directly at `http://localhost:3000`, and the API health endpoint is at `http://localhost:4000/api/v1/health`.

Swagger is available at `http://localhost:8080/api/docs`.

Default account for the first startup

- Email — `admin@osint.local`
- Password — `Admin123!osint`

Configure the initial account with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Set `SEED_ADMIN_ENABLED=false` to disable automatic creation in production.

## Tests

```bash
# Unit tests for geometry, analytics, metadata and export
node --experimental-strip-types --test \
  apps/api/src/modules/evidence/file-metadata.util.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-geometry.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-export.test.mjs
```

The HTTP end-to-end tests require a separate running stack.

```bash
# End-to-end tests against the running Docker stack
node scripts/e2e-test.mjs
```

## Sherlock and Holehe

For the optional integrations, install the tools and set `SHERLOCK_EXECUTABLE` and `HOLEHE_EXECUTABLE` to their absolute paths on the API server. The providers are disabled until configured. A matching username does not establish that profiles belong to the same person. Check email addresses only when authorized.
