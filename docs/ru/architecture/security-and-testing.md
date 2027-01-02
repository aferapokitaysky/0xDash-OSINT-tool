**[🇷🇺 Русский](security-and-testing.md) · [🇺🇦 Українська](../../uk/architecture/security-and-testing.md) · [🇬🇧 English](../../en/architecture/security-and-testing.md)**

# Безопасность и тестирование 0xDash

## Модель безопасности

### 1. Аутентификация, секреты и контроль доступа (RBAC)
- **JWT + Refresh Token Rotation**: короткоживущие access-токены + хранимые refresh-токены, просмотр и отзыв активных сессий, нормализация email (`trim().toLowerCase()`), единая политика паролей (`min(12)` при регистрации и смене пароля) и rate limiting (`@Throttle`) на auth-эндпоинтах.
- **2FA / TOTP**: двухфакторная аутентификация и генерация 12-словной seed-фразы восстановления.
- **RBAC + Row-Level Access Control**: роли `ADMIN`, `ANALYST`, `VIEWER` проверяются через `RolesGuard`, а доступ к доскам, сущностям, уликам, мониторам кошельков, watchlists и поиску изолируется через `AccessControlService`.
- **Шифрование ключей и настроек**: пользовательские API-ключи провайдеров и настройки AI хранятся в таблице `SystemSetting` в зашифрованном виде (`AES-256-GCM`); управление ключами и AI-конфигурацией ограничено ролью `ADMIN`.
- **Межсервисная аутентификация AI-агента**: `AI_AGENT_INTERNAL_SECRET` защищает внутренний канал `api → ai-agent`.

### 2. Защита от SSRF, ReDoS и злоупотреблений ресурсами
- **Активные сетевые провайдеры** (`http-headers`, `ssl-cert`, `port-scan`, `web-tech-trackers`, `well-known-recon`, `favicon-hash`, `js-endpoint-miner`):
  - Только `http:` и `https:`; блокировка `localhost`, `.local`, `.internal`, Docker-имён, Loopback, RFC1918, CGNAT, ULA, link-local и cloud metadata (`169.254.0.0/16`, `fe80::/10`, `fd00:ec2::254`, IPv4-mapped IPv6).
  - Ручная обработка редиректов (`redirect: 'manual'`, до 3 хопов) с отменой промежуточных тел и повторной SSRF-проверкой каждого `Location`.
  - Потоковое ограничение объёма ответов (`readCappedText`) и строгие таймауты (`AbortSignal.timeout`).
- **Python AI-агент (`services/ai-agent`)**:
  - Блокировка IPv4-mapped, NAT64 (`64:ff9b::/96`), 6to4 (`2002::/16`) и Teredo (`2001::/32`) в `_is_non_public_ip`.
  - Линейный `HTMLParser` (иммунитет к ReDoS на больших HTML-страницах), таймауты `asyncio.wait_for` (60 с) для вызовов Gemini, сериализация всех мутирующих инструментов (`MUTATING_TOOLS`) и атомарная запись кэша через `tempfile.mkstemp` + `os.replace`.
- **Ollama URL guard**: проверка протокола, запрет встроенных учётных данных, блокировка decimal IP, cloud metadata и DNS-резолва в link-local адреса.
- **ReDoS-защита Wappalyzer**: ограничение размеров HTML (200 КБ), JS-бандла (140 КБ), числа `<meta>` (200) и длин символьных классов в регулярных выражениях.

### 3. Безопасность фронтенда, Nginx и файлов
- **Санитизация URL**: единые функции `safeHttpUrl` и `safeAppOrHttpUrl` блокируют `javascript:`, `data:`, управляющие символы и невалидные URI во всех ссылках доски, инспектора и досье.
- **Заголовки безопасности Nginx**: единый источник без дубликатов (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`), условный `map $http_upgrade $connection_upgrade`.
- **Защита от zip-бомб и XSS в экспортах**: лимит `maxOutputLength: 524_288` при разборе Office XML, санитизация имён файлов Multer, экранирование `escapeHtml` в HTML/PDF отчёте.
- **Чистое удаление досок**: `DELETE /api/v1/investigations/:id` каскадно удаляет файлы улик с диска, историю AI-чата, осиротевшие сущности без активных связей и устаревшие документы OpenSearch.

---

## Автоматическое тестирование

### 1. Юнит-тесты API и Web (165 тестов, Node native test runner)
Выполняются без Docker за несколько секунд:

```bash
# PowerShell (Windows)
$tests = @(Get-ChildItem apps -Recurse -Filter "*.test.mjs" | Select-Object -ExpandProperty FullName)
node --experimental-strip-types --test @tests

# Bash (Linux / macOS)
node --experimental-strip-types --test $(find apps -name "*.test.mjs")
```

Покрывают: `normalize-entity`, `ssrf.util`, `wappalyzer-engine` (включая ReDoS-тест), `file-metadata.util`, крипто-провайдеры (`crypto-aml`, `crypto-contract`, `crypto-labels`, `bitcoin-utxo`, `crypto-price`, `history-sources`, `tron-history`, `utxo-transaction-graph`, `read-json-limited`), `phone-osint`, `socmint-utils`, `new-providers`, `osint-fact-blocks`, `tech-stack-data`, `whiteboard-snap`, `whiteboard-geometry`, `whiteboard-placement`, `whiteboard-3d-physics`, `whiteboard-briefing`, `whiteboard-export`, `board-link-suggestions`, `map-geo`, `dossier-data`, `provider-blocks`, `brand-assets`, `utils`.

### 2. Юнит-тесты Python AI-агента (30 тестов)

```bash
PYTHONPATH=services/ai-agent python -m unittest services/ai-agent/tests/test_rag_and_tools.py -v
```

Покрывают: Hybrid Vector + BM25 RAG (включая кириллицу), LRU/TTL-кэш эмбеддингов, все 43 схемы инструментов, защиту `analyst-pad`, SSRF (IPv4/IPv6/NAT64/6to4/Teredo), ReDoS-устойчивость HTML-парсера, сериализацию `MUTATING_TOOLS` и модели Gemini.

### 3. Сквозные E2E-тесты (`scripts/e2e-test.mjs`)

```bash
node scripts/e2e-test.mjs
```

Проверяют живой стек через Nginx: healthcheck → авторизация → создание доски → привязка сущностей → обогащение `http-headers` → сохранение/перезагрузка полного графа → `evidence`/`timeline`/`activity`/`providers` → `PATCH` тегов → SSR-маршруты → профиль/сессии/seed-фраза → удаление тестовой доски и проверку отсутствия «висячих» сущностей.
