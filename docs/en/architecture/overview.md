**[🇷🇺 Русский](../../ru/architecture/overview.md) · [🇺🇦 Українська](../../uk/architecture/overview.md) · [🇬🇧 English](overview.md)**

# 0xDash architecture

## System overview

**0xDash** is a TypeScript monorepo (`pnpm workspaces`) with a web interface, an API server with background enrichment queues, shared type/SDK packages and Docker Compose infrastructure.

```mermaid
flowchart LR
  User["Analyst (browser)"] --> Nginx["Nginx Reverse Proxy (:8080 / :8081)"]
  Nginx -->|"/"| Web["Next.js 14 Frontend (:3000)"]
  Nginx -->|"/api/*"| Api["NestJS API (:4000)"]
  Api --> PG["PostgreSQL 16 (Prisma)"]
  Api --> Redis["Redis 7 (BullMQ queues)"]
  Api --> OS["OpenSearch 2"]
  Redis --> Worker["Enrichment and file workers"]
  Worker --> Providers["24 OSINT providers (public APIs / DNS / TLS / TCP)"]
```

## Monorepo structure

```text
.
├── apps/
│   ├── api/                        # NestJS Backend
│   │   ├── prisma/                 # Prisma database schema and migrations
│   │   └── src/
│   │       ├── common/             # RBAC guards, AccessControlService, Zod pipes
│   │       └── modules/
│   │           ├── auth/           # JWT, refresh tokens, 2FA/TOTP, profile, sessions, seed phrase
│   │           ├── investigations/ # Boards, entities, graph, timeline, correlations, Pivot Playbooks
│   │           ├── entities/       # Cross-case entity registry and dossiers
│   │           ├── providers/      # Registry of 24 OSINT providers and BullMQ worker
│   │           ├── evidence/       # Evidence uploads and synchronous EXIF/PDF/Office analysis
│   │           ├── activity/       # User activity audit log
│   │           └── health/         # Health check endpoints
│   └── web/                        # Next.js 14 App Router Frontend
│       └── src/
│           ├── app/                # Pages (/, /investigations, /investigations/[id], /intelligence, /entities, /import, /logs, /settings, /login)
│           ├── components/
│           │   ├── dashboard/      # Sidebar, folders/favorites, board cards, settings dialog
│           │   ├── whiteboard/     # Infinite canvas, geometry, 2D/3D maps, 3D graph, export
│           │   └── ui/             # Basic UI primitives (GlassSelect, buttons, cards)
│           └── lib/                # API client, IOC type detection, folder utilities
├── packages/
│   ├── types/                      # Shared TypeScript types and Zod schemas (@osint/types)
│   └── plugin-sdk/                 # BaseProvider class (@osint/plugin-sdk)
├── docs/                           # Detailed module documentation
├── nginx/                          # Reverse proxy configuration
├── scripts/                        # End-to-end tests (e2e-test.mjs)
└── docker-compose.yml              # Full container stack
```

## Infrastructure services (`docker-compose.yml`)

| Service | Image | Internal port | Host port (default) | Purpose |
|---|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | `80` | `${NGINX_PORT:-8080}` | Single entry point, proxies `/` → `web` and `/api/` → `api` |
| `web` | `osint-web` (Node 20) | `3000` | `3000` | Next.js 14 standalone SSR/CSR frontend |
| `api` | `osint-api` (Node 20) | `4000` | `4000` | NestJS API and embedded BullMQ workers |
| `postgres` | `postgres:16-alpine` | `5432` | `${POSTGRES_PORT:-5432}` | Main relational database (users, boards, entities, graphs, results) |
| `redis` | `redis:7-alpine` | `6379` | `${REDIS_PORT:-6379}` | BullMQ queue broker (`enrichment`, `file-analysis`) |
| `opensearch` | `opensearch:2.17.1` | `9200` | `9200` | Full-text indexing and search |

## OSINT check lifecycle

1. The analyst manually selects **Check**, **Pivot**, or a specific provider from the card’s context menu.
2. `POST /api/v1/entities/:id/enrichments` checks access and queues a job in Redis/BullMQ (`enrichment`).
3. `EnrichmentProcessor` selects suitable active providers from `ProviderRegistry` (all or only those requested).
4. Each provider calls `BaseProvider.run()` and returns `data`, `relatedEntities` and `riskSignals`.
5. The worker stores `ProviderResult`, creates `Finding` records for risk signals and upserts related entities and `EntityRelation`.
6. `GET /api/v1/investigations/:id/graph` returns deduplicated results (the latest per provider) for root **and related** nodes. The board automatically builds result cards and 2D/3D maps.
