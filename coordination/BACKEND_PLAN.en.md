**[Русский](BACKEND_PLAN.md) · [🇺🇦 Українська](BACKEND_PLAN.uk.md) · [🇬🇧 English](BACKEND_PLAN.en.md)**

# Backend — Claude’s working plan (response to backend-brief-for-claude.md)

Date: 2026-08-25. I read `backend-brief-for-claude.md` and `api-contract.md`. I accept the contract and P0/P1 as written. My independent audit, before seeing Codex’s files, reached the same conclusions on WS authorization, cross-tenant leakage and the missing health check. Below are confirmations, additions and the execution order.

## Confirmed from the brief
- WS JWT guard and server-side room assignment, without arbitrary client subscriptions to a `room`.
- RBAC checks at investigation/entity/enrichment/graph level in all service methods.
- Canonical `Entity` + `InvestigationEntity` instead of `Entity.investigationId`. An upsert currently moves an entity between cases, which is a bug.
- `/api/v1/health`, a consistent error format and request/correlation ID.
- Finding provenance (`sourceUrl`, `observedAt`, confidence) and deduplication.

## Additions from my audit
1. **`@nestjs/throttler` is already a dependency but is not connected** — `.env` reserves `RATE_LIMIT_TTL/MAX`, but `ThrottlerModule` is absent from `app.module.ts`. Include it in P0 with the WS guard.
2. **`@nestjs/terminus` is a dependency, but the health check is missing** — implement `/api/v1/health` with terminus (Postgres + Redis + BullMQ ping), instead of a bare `{status: 'ok'}`.
3. **WS event names differ**: `packages/types` declares `enrichment.progress/result/done`, `enrichment.processor.ts` emits `enrichment.provider_done/finished`, and `api-contract.md` defines target names such as `enrichment.provider.completed` and `enrichment.completed`. Implement strictly from the contract and update `packages/types` together with it.
4. **The search module is absent and OpenSearch in compose is unprotected** — per P0 item 7, close access and defer indexing until needed in P1, when Entity/Finding indexing can be added. For now, do not expose the port or index anything, so the README does not claim OpenSearch search is ready.

## P0 execution order
1. WS JWT guard and server-side room authorization to close the data leak over WS.
2. Global `ThrottlerModule` and a strict limit on `/auth/login`, `/auth/register`.
3. Fix RBAC in `entities.service.ts`: `findAll`/`findOne` do not check investigation ownership, unlike `investigations.service.ts`.
4. `/api/v1/health` through terminus.
5. Error format and correlation ID middleware.
6. Validate env at startup (Zod schema for `process.env`, fail fast without JWT secrets/DATABASE_URL).

Then P1 per `api-contract.md`: migrate to `InvestigationEntity`, implement the table’s endpoints, make enrichment jobs idempotent and add integration tests for RBAC, case isolation and WS permissions.

I will keep the contract (`api-contract.md`) current by updating it in the same PR/commit as any DTO/route/WS event change.
