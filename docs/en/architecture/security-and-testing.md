**[🇷🇺 Русский](../../ru/architecture/security-and-testing.md) · [🇺🇦 Українська](../../uk/architecture/security-and-testing.md) · [🇬🇧 English](security-and-testing.md)**

# Security & Automated Testing

## Security Controls

- **Authentication, RBAC & Encrypted Secrets**:
  - Short-lived JWT access tokens + refresh token rotation + active session revocation + 2FA/TOTP + case-insensitive normalized emails (`trim().toLowerCase()`) + unified 12-char password minimum + `@Throttle` rate limiting.
  - Role-based (`ADMIN`, `ANALYST`, `VIEWER`) and row-level tenant isolation via `AccessControlService` across investigations, entities, wallet monitors, watchlists, and search.
  - Provider API keys and AI config are stored encrypted (**AES-256-GCM**) in the Prisma-migrated `SystemSetting` table and restricted to `ADMIN`.
  - `AI_AGENT_INTERNAL_SECRET` authenticates internal `api → ai-agent` traffic.
- **SSRF, ReDoS & Abuse Hardening**:
  - All active HTTP/TLS/TCP providers enforce `assertPublicHttpUrl`, manual redirect validation (up to 3 hops with body cancellation), streaming `readCappedText`, and strict timeouts.
  - `services/ai-agent` blocks IPv4-mapped, NAT64 (`64:ff9b::/96`), 6to4 (`2002::/16`), and Teredo (`2001::/32`) SSRF targets, parses HTML with a linear $O(N)$ `HTMLParser`, enforces 60s `asyncio.wait_for` LLM timeouts, serializes all mutating tools (`MUTATING_TOOLS`), and writes RAG cache atomically via `tempfile.mkstemp`.
  - `wappalyzer-engine.ts` bounds HTML/JS lengths, `<meta>` counts, and regex character classes to prevent polynomial ReDoS.
  - `ollamaUrl` rejects embedded credentials, decimal IPs, cloud metadata, and DNS records resolving to link-local addresses.
- **Frontend, Nginx & Cleanup Hygiene**:
  - Strict `safeHttpUrl` / `safeAppOrHttpUrl` sanitization on every external link; `escapeHtml` on printable HTML/PDF reports; zip-bomb `maxOutputLength` cap on Office XML parsing.
  - Nginx emits a single canonical set of security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) and uses conditional `map $http_upgrade $connection_upgrade`.
  - `DELETE /api/v1/investigations/:id` cleanly cascades evidence files on disk, persisted AI chat history, unreachable orphan entities, and OpenSearch documents.

## Automated Tests

- **API & Web Unit Tests (165 tests, Node native test runner)**:
  ```bash
  node --experimental-strip-types --test $(find apps -name "*.test.mjs")
  ```
- **Python AI Agent Unit Tests (30 tests)**:
  ```bash
  PYTHONPATH=services/ai-agent python -m unittest services/ai-agent/tests/test_rag_and_tools.py -v
  ```
- **End-to-End Docker Stack Suite (`scripts/e2e-test.mjs`)**:
  ```bash
  node scripts/e2e-test.mjs
  ```
