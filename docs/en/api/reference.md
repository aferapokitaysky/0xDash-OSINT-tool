**[🇷🇺 Русский](../../ru/api/reference.md) · [🇺🇦 Українська](../../uk/api/reference.md) · [🇬🇧 English](reference.md)**

# 0xDash REST API reference

The base prefix for all endpoints is `/api/v1`.
Interactive OpenAPI / Swagger documentation is available at `/api/docs`.

Protected routes require `Authorization: Bearer <accessToken>`. Access is checked through RBAC (`ADMIN`, `ANALYST`, `VIEWER`) and `AccessControlService`.

---

## Authentication and profile (`/api/v1/auth`)

| Method | Path | Roles | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Register a new user |
| `POST` | `/auth/login` | Public | Sign in with `email`, `password` and optional `totpCode` → `accessToken`, `refreshToken` |
| `POST` | `/auth/refresh` | Public | Refresh the token pair using `refreshToken` |
| `POST` | `/auth/logout` | Auth | Revoke the current `refreshToken` |
| `GET` | `/auth/me` | Auth | Current user profile and statistics (boards, entities, relations) |
| `PATCH` | `/auth/profile` | Auth | Update the display name (`displayName`) |
| `POST` | `/auth/change-password` | Auth | Change the password after verifying the current one |
| `POST` | `/auth/seed-phrase` | Auth | Generate a 12-word recovery seed phrase |
| `GET` | `/auth/sessions` | Auth | List active sessions (refresh tokens) |
| `POST` | `/auth/sessions/revoke-others` | Auth | End all other sessions |

---

## Investigations / Boards (`/api/v1/investigations`)

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/investigations` | All | List accessible boards with entity/evidence counts |
| `POST` | `/investigations` | ADMIN, ANALYST | Create a board (`title`, `description`, `tags`) |
| `GET` | `/investigations/:id` | All | Board details |
| `PATCH` | `/investigations/:id` | ADMIN, ANALYST | Update title, description, folder/favorite tags (`folder:*`, `fav`) and status |
| `DELETE` | `/investigations/:id` | ADMIN, ANALYST | Delete a board |
| `GET` | `/investigations/:id/entities` | All | List entities attached to the board |
| `POST` | `/investigations/:id/entities` | ADMIN, ANALYST | Create/attach an entity (`kind`, `value`, `notes`) |
| `DELETE` | `/investigations/:id/entities/:entityId` | ADMIN, ANALYST | Detach an entity from the board |
| `GET` | `/investigations/:id/graph` | All | Full graph: nodes with deduplicated `results` and `findings` for root and related nodes, edges and saved overlay (`positions`, `notes`, `maps`, `manualEdges`, `clusters`, `strokes`, `snapshots`) |
| `POST` | `/investigations/:id/graph` | ADMIN, ANALYST | Save the board overlay state |
| `GET` | `/investigations/:id/timeline` | All | Investigation event timeline |
| `GET` | `/investigations/:id/correlations` | All | Cross-case correlations showing which other accessible boards contain this board’s entities |
| `POST` | `/investigations/:id/pivot/:entityId` | ADMIN, ANALYST | Pivot Playbook: queue enrichment for the entity and nearest neighbors (up to 5 nodes) |

---

## Entities and OSINT providers (`/api/v1/entities`, `/api/v1/providers`)

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/entities` | All | Cross-case entity registry (optional `?investigationId=`) |
| `GET` | `/entities/:id` | All | Full entity dossier (results, risks, incoming/outgoing relations) |
| `POST` | `/entities/:id/enrichments` | ADMIN, ANALYST | Run an OSINT check (body `{ providers?: string[] }` for all or selected providers) |
| `GET` | `/providers` | All | List all 24 providers with `enabled` status and supported types |

---

## Evidence, file OSINT and audit (`/api/v1/investigations/:id/evidence`, `/api/v1/activity`)

| Method | Path | Roles | Description |
|---|---|---|---|
| `GET` | `/investigations/:id/evidence` | All | List uploaded evidence for the board |
| `POST` | `/investigations/:id/evidence/files` | ADMIN, ANALYST | Asynchronously upload an evidence file to the `file-analysis` queue |
| `POST` | `/investigations/:id/file-intel` | ADMIN, ANALYST | Synchronous file OSINT analysis (`multipart/form-data`, up to 10 MB): SHA-256/MD5, JPEG EXIF+GPS, PNG, PDF, DOCX/XLSX/PPTX and attachment of a `HASH` entity |
| `GET` | `/activity` | All | Global user activity audit log |
| `GET` | `/health` | Public | Check API and connection readiness |
