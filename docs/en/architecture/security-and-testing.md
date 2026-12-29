**[🇷🇺 Русский](../../ru/architecture/security-and-testing.md) · [🇺🇦 Українська](../../uk/architecture/security-and-testing.md) · [🇬🇧 English](security-and-testing.md)**

# 0xDash security and testing

## Security model

### 1. Authentication and access control (RBAC)
- **JWT and refresh-token rotation**: short-lived access tokens and stored refresh tokens, with active session listing and revocation.
- **2FA / TOTP**: two-factor authentication and recovery seed-phrase generation.
- **RBAC and row-level access control**: `RolesGuard` checks `ADMIN`, `ANALYST`, `VIEWER`, and `AccessControlService` filters access to each board, entity, evidence item and cross-case correlation. Analysts cannot see others’ private investigations.

### 2. SSRF protection for active network providers
All providers connecting directly to target hosts (`http-headers`, `ssl-cert`, `port-scan`, `web-tech-trackers`, `well-known-recon`) implement layered SSRF protection.
- Only `http:` and `https:` schemes are allowed.
- Block `localhost`, `.local`, `.internal` and single-label internal Docker names (`postgres`, `redis`, `opensearch`, `api`, `web`, `nginx`).
- A preliminary DNS lookup (`dns.promises.lookup(..., { all: true })`) blocks the following addresses.
  - Loopback (`127.0.0.0/8`, `::1`).
  - RFC1918 private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
  - Link-local and cloud metadata (`169.254.0.0/16`, `fe80::/10`).
  - CGNAT (`100.64.0.0/10`), ULA (`fc00::/7`) and `0.0.0.0` / `::`.
- HTTP redirects are handled manually (`redirect: 'manual'`, at most 3 hops), with a new SSRF check for each `Location`.
- All network calls have strict timeouts (`AbortSignal.timeout` / `socket.setTimeout`).

### 3. Safe file processing and exports
- **ZIP bomb protection**: parsing `docProps/core.xml` in Office documents (`file-metadata.util.ts`) checks compressed and uncompressed sizes. `inflateRawSync` has a hard `maxOutputLength: 524_288` limit (512 KB), and uploads are limited to 10 MB.
- **XSS protection for HTML/PDF export**: all user strings (board title, indicators, notes) are escaped via `escapeHtml` and opened in an isolated Blob URL with `noopener,noreferrer`.
- **Pivot Playbook DoS protection**: an automatic enrichment cascade is limited to 5 nodes per run.

---

## Automated testing

### Unit tests (23 tests, Node native test runner)
No running Docker is required. They take about 150 ms.

```bash
node --experimental-strip-types --test \
  apps/api/src/modules/evidence/file-metadata.util.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-geometry.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-export.test.mjs
```

Coverage includes
- Parsing JPEG EXIF and GPS, PDF Info dictionaries and Office DOCX `docProps/core.xml`.
- Card and four-handle geometry, Bézier curves, box selection and edge deduplication.
- IOC extraction from text, OSINT Query Builder, graph analysis (BFS shortest paths, hub centrality, radial/cluster/Tidy layouts), Haversine distance and travel time.
- Markdown report generation, STIX 2.1 bundles and XSS escaping in HTML reports.

### End-to-end tests (`scripts/e2e-test.mjs`, 11 scenarios)
Test the running stack through Nginx (`http://localhost:8081`).

```bash
node scripts/e2e-test.mjs
```

Steps: API health check → authentication → board creation → entity attachment → enrichment → save/reload the full board state → check `evidence`/`timeline`/`activity`/`providers` → update folders/favorites (`PATCH`) → SSR routes through Nginx → profile/sessions/seed phrase → delete the test board.
