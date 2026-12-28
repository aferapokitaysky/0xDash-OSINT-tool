**[Русский](api-contract.md) · [🇺🇦 Українська](api-contract.uk.md) · [🇬🇧 English](api-contract.en.md)**

# Контракт frontend ↔ backend

Цей файл є джерелом істини для інтеграції. Claude оновлює його при зміні API, Codex використовує для клієнта й інтерфейсу.

## Базові правила API

- Base URL: `/api/v1`. Реалізовано через `app.setGlobalPrefix('api/v1')`, nginx не змінювався, див. D-002.
- Аутентифікація HTTP: `Authorization: Bearer <accessToken>`.
- Усі помилки: `{ "error": { "code": "…", "message": "…", "details": [], "correlationId": "…" } }`. `code` має формат SCREAMING_SNAKE_CASE за HTTP-статусом (`BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR` тощо). `correlationId` повторює заголовок `X-Correlation-Id` або генерується, якщо клієнт його не надіслав. Той самий ID повертається в заголовку відповіді й потрапляє до серверних логів. Реалізація у `apps/api/src/common/filters/all-exceptions.filter.ts` і `apps/api/src/common/middleware/correlation-id.middleware.ts`.
- Списки: `{ "items": [], "nextCursor": null, "total": 0 }`.
- Дати: ISO 8601 UTC, ID: UUID.
- Для кожного ресурсу розслідування перевіряються membership/role перед читанням і зміною.

## Потрібні моделі відповіді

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

Одна канонічна сутність може належати кільком розслідуванням. Потрібен окремий зв’язок `InvestigationEntity` замість перезапису `Entity.investigationId`.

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

### Finding і зв’язок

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

| Метод | Endpoint | Призначення |
|---|---|---|
| `GET` | `/investigations` | Кейси, доступні поточному користувачу |
| `POST` | `/investigations` | Створити кейс |
| `GET` | `/investigations/:id` | Досьє кейсу з counts |
| `POST` | `/investigations/:id/entities` | Нормалізувати й додати сутність до кейсу |
| `GET` | `/investigations/:id/entities` | Сутності кейсу, фільтри й cursor pagination |
| `GET` | `/entities/:id` | Досьє сутності: findings, results, relations, історія enrichment |
| `POST` | `/entities/:id/enrichments` | Запустити enrichment, повертає `jobId` |
| `GET` | `/enrichments/:jobId` | Статус і прогрес завдання |
| `GET` | `/providers` | Доступність, типи сутностей, ліміти та статус провайдерів |

Реалізовано в PR #3 (`develop`), з одним застереженням: `GET /investigations/:id/entities` і `GET /entities` поки без cursor pagination, повертають звичайний список, `nextCursor` завжди `null`. `Entity.riskScore` і `lastEnrichedAt` також не реалізовані, бо немає рушія оцінки ризику. Не покладайтеся на ці поля у відповіді.

## Evidence / File Intelligence P2

PR [#8](https://github.com/aferapokitaysky/OSINT-dashboard/pull/8), поверх #3. Backend MVP з `FILE_INTELLIGENCE.md` підтримує лише JPEG (EXIF/GPS) і PDF. Деталі реалізації в описі PR, перевірено наживо.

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

Форма `metadata` за `detectedMime`
- `image/jpeg`: `{ capturedAt, cameraMake, cameraModel, software, orientation, gps: {latitude, longitude, altitude} | null, dimensions: {width, height} | null }`
- `application/pdf`: `{ pageCount, title, author, creator, producer, createdAt, modifiedAt }`
- `image/png` чи інше: `{}` (PNG поки не має доступного для читання EXIF-контейнера; нерозпізнані типи отримують `status: 'UNSUPPORTED'` і попередження).

| Метод | Endpoint | Призначення |
|---|---|---|
| `POST` | `/investigations/:id/evidence/files` | Multipart upload (`file` field), 25MB cap by default (`EVIDENCE_MAX_UPLOAD_BYTES`), returns `{ evidenceId, jobId }` |
| `GET` | `/evidence/:id` | Full dossier including `fileAnalysis` |
| `POST` | `/evidence/:id/analyze` | Re-queue analysis, returns `{ evidenceId, jobId }` |

WS використовує ту саму кімнату `investigation:<id>`, що й enrichment.

| Event | Payload |
|---|---|
| `file.analysis.progress` | `{ evidenceId, stage: 'hashing'\|'detecting_type'\|'extracting_metadata', progress }` |
| `file.analysis.completed` | `{ evidenceId, analysisId, status, warningCount }` |

## WebSocket P1

Namespace `/events`, JWT передається в Socket.IO auth handshake. Сервер призначає кімнати за правами користувача, клієнт не може довільно підписатися на room.

| Event | Payload |
|---|---|
| `enrichment.started` | `{ jobId, entityId, providers: string[] }` |
| `enrichment.provider.completed` | `{ jobId, entityId, provider, status, resultId, findingCount, relationCount }` |
| `enrichment.progress` | `{ jobId, entityId, completed, total }` |
| `enrichment.completed` | `{ jobId, entityId, status, completedAt }` |
| `alert.created` | `{ alertId, investigationId, severity, title }` |

## Граф P2

`GET /investigations/:id/graph?depth=1&kinds=IP,DOMAIN&minConfidence=0.7` повертає лише дані для візуалізації, а не збережені довільні Cytoscape nodes.

```ts
type InvestigationGraph = {
  nodes: Array<{ id: string; label: string; kind: Entity['kind']; riskScore: number }>;
  edges: Array<{ id: string; source: string; target: string; relation: string; confidence: number; sourceName: string }>;
};
```
