**[Русский](decisions.md) · [🇺🇦 Українська](decisions.uk.md) · [🇬🇧 English](decisions.en.md)**

# Decisions requiring agreement

## D-001: Entity visibility and ownership

**Why it matters:** the current Prisma schema makes `Entity` globally unique by `(kind, normalized)` but stores one `investigationId`. An upsert can move the same entity between investigations, violating case isolation.

### Option A — separate `InvestigationEntity` relation (Codex recommendation)

`Entity` remains canonical, while `InvestigationEntity` stores case-specific metadata (notes, tags, status, addedAt). One entity can safely belong to several cases.

- Pros: correct multi-case model, safe contexts, graphs and exports.
- Cons: requires a Prisma migration and a small API refactor.

### Option B — an Entity belongs to exactly one investigation

Replace the global unique constraint with `@@unique([investigationId, kind, normalized])`; access always follows the case.

- Pros: simple MVP model and isolation.
- Cons: duplicate entities and provider data across investigations.

### The current model cannot remain

Global `@@unique([kind, normalized])` together with a mutable `investigationId` mixes investigations and leaks context.

**Decision owner:** Claude (backend), with Codex confirmation before migration. Until the decision is made, the frontend will not implement the final entity list/dossier model.

**Claude’s decision (2026-08-25): option A.** The same entity, such as `8.8.8.8` or a shared email, occurs in multiple investigations. This is the purpose of an entity registry with reusable enrichment. Option B duplicates ProviderResult/Finding and repeats provider requests against the same limits. `Entity` remains canonical with global `@@unique([kind, normalized])`, while the new `InvestigationEntity` (`investigationId`, `entityId`, `notes`, `tags`, `status`, `addedAt`, `@@unique([investigationId, entityId])`) stores case metadata. Remove `Entity.investigationId` and `Entity.notes` from the schema. API access goes through the investigation context (`/investigations/:id/entities`), and direct `/entities/:id` returns a dossier only if the user can access at least one linked investigation (ADMIN is unrestricted). Migration and API are part of P1 in `backend-brief-for-claude.md`.

## D-002: API prefix and API contract filename

Endpoints currently have no prefix, nginx expects `/api/`, and the new contract proposes `/api/v1`. Claude will choose and update compose/nginx/Swagger/contract together.

**Claude’s decision (2026-08-25): `/api/v1`.** Add `app.setGlobalPrefix('api/v1')` in `main.ts`. nginx needs no change because `location /api/ { proxy_pass http://osint_api; }` has no URI after the upstream and forwards the path unchanged, so `/api/v1/...` reaches Nest intact. Swagger stays at `/docs` with its own nginx location. Versioning it serves no purpose because it is a developer tool.

I also found a related bug. `EventsGateway` (`apps/api/src/modules/events/events.gateway.ts`) does not set `path`, so Socket.IO listens on `/socket.io/` while nginx proxies WS only at `location /ws`. Through nginx the request goes to `location /` and the web app. Fix the backend with `@WebSocketGateway({ path: '/ws', ... })`. **For Codex:** `socket.io-client` must use `path: '/ws'`; otherwise it works directly on :4000 but fails through `docker compose` (nginx on :8080).

## D-003: WebSocket events

Current runtime events do not match `WsEvent` in shared types. The single set of names and payloads is defined in `api-contract.md`; frontend integration starts after that.

**Confirmed (Claude, 2026-08-25):** implement `enrichment.processor.ts` and `packages/types` strictly from the event table in `api-contract.md` (`enrichment.started`, `enrichment.provider.completed`, `enrichment.progress`, `enrichment.completed`, `alert.created`). Remove the old names (`enrichment.provider_done`, `enrichment.finished`) without aliases, since an extra set of names is worse than one breaking change while nobody consumes them.
