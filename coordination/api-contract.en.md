**[Русский](api-contract.md) · [🇺🇦 Українська](api-contract.uk.md) · [🇬🇧 English](api-contract.en.md)**

# Frontend ↔ backend contract

This file is the source of truth for integration. Claude updates it when the API changes, and Codex uses it for the client and UI.

## Basic API rules

- Base URL: `/api/v1`. Implemented with `app.setGlobalPrefix('api/v1')`; nginx was unchanged, see D-002.
- HTTP authentication: `Authorization: Bearer <accessToken>`.
- All errors: `{ "error": { "code": "…", "message": "…", "details": [], "correlationId": "…" } }`. `code` uses SCREAMING_SNAKE_CASE based on HTTP status (`BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`, etc.). `correlationId` echoes `X-Correlation-Id` or is generated if the client did not send it. The same ID is returned in the response header and written to server logs. Implementation: `apps/api/src/common/filters/all-exceptions.filter.ts` and `apps/api/src/common/middleware/correlation-id.middleware.ts`.
- Lists: `{ "items": [], "nextCursor": null, "total": 0 }`.
- Dates: ISO 8601 UTC; IDs: UUID.
- Check membership/role for every investigation resource before reading or modifying it.

## Required response models

### Investigation

```ts
type Investigation = {
  id: string;
  title: string;
  description?: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'CLOSED' | 'ARCHIVED';
  tags: string[];
  owner: { id: string; displayName: string };
  counts: { entities: number; findings: number; evidence: number; alerts: number };
  createdAt: string;
  updatedAt: string;
};
```

### Case entity

A canonical entity can belong to several investigations. Use a separate `InvestigationEntity` relation instead of overwriting `Entity.investigationId`.

```ts
type Entity = {
  id: string;
  kind: 'EMAIL' | 'USERNAME' | 'DOMAIN' | 'IP' | 'PHONE' | 'CRYPTO_WALLET' | 'SOCIAL_PROFILE' | 'COMPANY' | 'PERSON' | 'ASN' | 'HASH' | 'URL';
  value: string;
  normalized: string;
  riskScore: number;
  lastEnrichedAt?: string;
};

type InvestigationEntity = {
  id: string;
  investigationId: string;
  entity: Entity;
  notes?: string;
  tags: string[];
  status: 'ACTIVE' | 'ARCHIVED' | 'EXCLUDED';
  addedAt: string;
};
```

### Finding and relation

```ts
type Finding = {
  id: string;
  entityId: string;
  source: string;
  sourceUrl?: string;
  type: string;
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  score: number;
  title: string;
  description: string;
  confidence: number;
  observedAt: string;
  fetchedAt: string;
};
```

## Endpoints P1

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/investigations` | Cases accessible to the current user |
| `POST` | `/investigations` | Create a case |
| `GET` | `/investigations/:id` | Case dossier with counts |
| `POST` | `/investigations/:id/entities` | Normalize and attach an entity to the case |
| `GET` | `/investigations/:id/entities` | Case entities, filters and cursor pagination |
| `GET` | `/entities/:id` | Entity dossier: findings, results, relations, enrichment history |
| `POST` | `/entities/:id/enrichments` | Start enrichment, returns `jobId` |
| `GET` | `/enrichments/:jobId` | Job status and progress |
| `GET` | `/providers` | Provider availability, entity types, limits and status |

Implemented in PR #3 (`develop`), with one caveat: `GET /investigations/:id/entities` and `GET /entities` do not yet support cursor pagination. They return a plain list with `nextCursor` always `null`. `Entity.riskScore` and `lastEnrichedAt` are also unimplemented because there is no risk-scoring engine. Do not rely on these response fields.

## Evidence / File Intelligence P2

PR [#8](https://github.com/aferapokitaysky/OSINT-dashboard/pull/8) is stacked on #3. The backend MVP from `FILE_INTELLIGENCE.md` supports only JPEG (EXIF/GPS) and PDF. Implementation details are in the PR description and were tested live.

```ts
type Evidence = {
  id: string;
  investigationId: string;
  kind: 'file' | 'note' | 'link';
  title: string; // original filename for uploads
  storagePath?: string;
  mimeType?: string;
  sha256?: string;
  sizeBytes?: number;
  createdAt: string;
  fileAnalysis?: FileAnalysis;
};

type FileAnalysis = {
  id: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'UNSUPPORTED';
  detectedMime: string | null; // from magic bytes, never trust mimeType above for security decisions
  sha256: string | null;
  sha1: string | null;
  md5: string | null;
  metadata: Record<string, unknown> | null; // shape depends on detectedMime, see below
  warnings: string[] | null;
  analyzedAt: string | null;
};
```

`metadata` shape by `detectedMime`
- `image/jpeg`: `{ capturedAt, cameraMake, cameraModel, software, orientation, gps: {latitude, longitude, altitude} | null, dimensions: {width, height} | null }`
- `application/pdf`: `{ pageCount, title, author, creator, producer, createdAt, modifiedAt }`
- `image/png` or anything else: `{}` (PNG EXIF is not read yet; unrecognized types receive `status: 'UNSUPPORTED'` and a warning).

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/investigations/:id/evidence/files` | Multipart upload (`file` field), 25MB cap by default (`EVIDENCE_MAX_UPLOAD_BYTES`), returns `{ evidenceId, jobId }` |
| `GET` | `/evidence/:id` | Full dossier including `fileAnalysis` |
| `POST` | `/evidence/:id/analyze` | Re-queue analysis, returns `{ evidenceId, jobId }` |

WS uses the same `investigation:<id>` room as enrichment.

| Event | Payload |
|---|---|
| `file.analysis.progress` | `{ evidenceId, stage: 'hashing'\|'detecting_type'\|'extracting_metadata', progress }` |
| `file.analysis.completed` | `{ evidenceId, analysisId, status, warningCount }` |

## WebSocket P1

Namespace `/events`; JWT is passed in the Socket.IO auth handshake. The server assigns rooms based on user permissions, and clients cannot subscribe to arbitrary rooms.

| Event | Payload |
|---|---|
| `enrichment.started` | `{ jobId, entityId, providers: string[] }` |
| `enrichment.provider.completed` | `{ jobId, entityId, provider, status, resultId, findingCount, relationCount }` |
| `enrichment.progress` | `{ jobId, entityId, completed, total }` |
| `enrichment.completed` | `{ jobId, entityId, status, completedAt }` |
| `alert.created` | `{ alertId, investigationId, severity, title }` |

## P2 graph

`GET /investigations/:id/graph?depth=1&kinds=IP,DOMAIN&minConfidence=0.7` returns visualization data only, not arbitrary saved Cytoscape nodes.

```ts
type InvestigationGraph = {
  nodes: Array<{ id: string; label: string; kind: Entity['kind']; riskScore: number }>;
  edges: Array<{ id: string; source: string; target: string; relation: string; confidence: number; sourceName: string }>;
};
```
