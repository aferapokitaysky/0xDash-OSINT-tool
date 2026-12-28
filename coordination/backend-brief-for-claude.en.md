**[Русский](backend-brief-for-claude.md) · [🇺🇦 Українська](backend-brief-for-claude.uk.md) · [🇬🇧 English](backend-brief-for-claude.en.md)**

# Backend brief for Claude: OSINT Platform

## Context

The repository has a NestJS, Prisma and BullMQ foundation. Codex owns the frontend. The goal is a working OSINT workspace using public sources. The full contract is in `coordination/api-contract.md`.

## P0: before new features

1. Add the missing API and web Dockerfiles or align Compose with the existing configuration.
2. Add `/api/v1/health` and align Nginx, the API prefix and health checks.
3. Fix CI to generate Prisma Client before typechecking and add the initial migration.
4. Implement a consistent error format, request/correlation IDs and structured logs without secrets or personal data.
5. Protect WebSocket with JWT, a CORS allowlist and server-side room authorization. Disallow arbitrary `room` subscriptions.
6. Check access to investigation/entity/enrichment/graph in every service method. Prevent cross-tenant leaks.
7. Do not expose Postgres, Redis or OpenSearch in production. Secure OpenSearch or remove it until indexing is implemented.
8. Reject default secrets in production and validate environment variables at startup.

## P1: end-to-end backend

1. Change the schema to canonical `Entity` plus `InvestigationEntity`. Upserts must not move entities between cases.
2. Implement routes and payloads from the API contract.
3. Normalize and strictly validate IPs, domains/IDNs, emails, URLs, hashes and wallets.
4. Add idempotency, cache TTLs, status, safe concurrency, retries and per-provider outcome logging to enrichment jobs.
5. Store provenance, `sourceUrl`, `observedAt` and confidence, and deduplicate findings and relations.
6. Add API/integration tests for RBAC, case isolation, WebSocket permissions, enrichment, provider errors and rate limits.

## Providers after P1

Add only public, permitted sources and respect their terms and limits. Prioritize RDAP, crt.sh, urlscan.io, URLhaus, MalwareBazaar, AlienVault OTX, Abuse.ch and ASN/BGP. Keep keys on the backend.

## File Intelligence after P1

Add isolated metadata and hash analysis for photos, PDF and Office documents. See `coordination/FILE_INTELLIGENCE.md` for the specification, models, API, WebSocket and security requirements.

## Out of scope

- Stolen credentials, data brokers, deanonymization bots and bypasses of paid or private APIs.
- AI conclusions without sources. Summaries must separate facts from inferences and cite evidence.

## P1 definition of done

- A new `ANALYST` creates a case and an entity.
- Runs enrichment and receives authorized live updates.
- Opens a dossier with provider results, findings and relations.
- Another `ANALYST` cannot see the case, its entity context or its WebSocket events.
- `pnpm install --frozen-lockfile && pnpm api:generate && pnpm typecheck && pnpm lint && pnpm build` passes and the Docker development stack starts.
