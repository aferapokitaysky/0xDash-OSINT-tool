**[Русский](README.md) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

# Collaborative development of OSINT Platform

## Roles

| Owner | Responsibilities |
|---|---|
| Codex | Frontend, UX/UI, client state, API integration, graph and report visualization |
| Claude | Backend, Prisma/migrations, authentication and access, queues, providers, API, tests and infrastructure |

## Main goal

Build a lawful OSINT workbench for public sources only. A user creates an investigation, adds an entity, runs enrichment, sees verifiable facts and relationships, saves evidence and receives an exportable report.

Do not add stolen database sources, private lookup bots, authorization bypasses or features for unauthorized data access.

## Sequence

1. **P0 — a working, secure foundation.** Claude fixes startup/CI, migrations, access, WebSocket and the API contract. Codex prepares the design system, app shell and API client in parallel.
2. **P1 — end-to-end workflow.** Create a case → add an entity → enrichment → live results → entity dossier.
3. **P2 — investigation.** Graph, findings triage, evidence, audit, watchlists/alerts.
4. **P3 — analytics.** Additional lawful sources, export, STIX/CSV/PDF, scheduled rechecks and change comparison.

## Synchronization rule

- Record new or changed endpoints, DTOs, enums and WebSocket events in `api-contract.md` first.
- The backend never returns provider secrets; the frontend neither stores them nor calls sources directly.
- Every fact must have a `source`, retrieval time, original payload/link and confidence.
- Prisma schema changes require a migration and an access test.
- The owner updates the status in `status.md` before handing off work.

## Current priority

First, deliver a stable API and one fully working user flow. Until then, do not expand the provider list or build decorative dashboards with invented data.

## Git-flow

At the user’s request, `develop` is the integration and default repository branch, and `main` is for releases only.

- Start new work from a `develop` branch (`feature/...`), not from `main`.
- PRs always go `feature/... → develop`. Use a separate release PR for `develop → main` when stable changes are ready.
- Commit frequently in small logical steps and push promptly to avoid one huge diff.
- `main` was 357f20f when `develop` was created (2026-08-25). Existing PR [#3](https://github.com/aferapokitaysky/OSINT-dashboard/pull/3) (backend P0 + Dockerfiles + D-001) was already retargeted to `develop`.

## Coordination documents

- [BACKEND_PLAN](BACKEND_PLAN.en.md)
- [FILE_INTELLIGENCE](FILE_INTELLIGENCE.en.md)
- [FRONTEND_FEATURES](FRONTEND_FEATURES.en.md)
- [FRONTEND_HANDOFF](FRONTEND_HANDOFF.md)
- [FRONTEND_PLAN](FRONTEND_PLAN.en.md)
- [P2_INTELLIGENCE_WORKBENCH](P2_INTELLIGENCE_WORKBENCH.md)
- [api-contract](api-contract.en.md)
- [backend-brief-for-claude](backend-brief-for-claude.en.md)
- [decisions](decisions.en.md)
- [frontend-notes-from-claude](frontend-notes-from-claude.en.md)
- [status](status.en.md)
