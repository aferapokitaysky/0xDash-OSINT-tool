**[🇷🇺 Русский](../../ru/architecture/security-and-testing.md) · [🇺🇦 Українська](security-and-testing.md) · [🇬🇧 English](../../en/architecture/security-and-testing.md)**

# Безпека й автоматичне тестування

## Механізми безпеки

- **Автентифікація, RBAC і шифрування секретів**:
  - Короткоживучі JWT access-токени + ротація refresh-токенів + керування активними сесіями + 2FA/TOTP + нормалізація email (`trim().toLowerCase()`) + мінімальна довжина пароля 12 символів + `@Throttle`.
  - Рольовий (`ADMIN`, `ANALYST`, `VIEWER`) і рядковий контроль доступу через `AccessControlService` у розслідуваннях, сутностях, моніторингу гаманців, watchlists і пошуку.
  - API-ключі провайдерів і налаштування AI зберігаються в таблиці `SystemSetting` у зашифрованому вигляді (**AES-256-GCM**); зміна дозволена лише `ADMIN`.
  - `AI_AGENT_INTERNAL_SECRET` захищає міжсервісний канал `api → ai-agent`.
- **Захист від SSRF, ReDoS і DoS**:
  - Активні провайдери використовують `assertPublicHttpUrl`, ручну перевірку редиректів (до 3 хопів), потокове обмеження `readCappedText` і таймаути.
  - `services/ai-agent` блокує IPv4-mapped, NAT64 (`64:ff9b::/96`), 6to4 (`2002::/16`) і Teredo (`2001::/32`), розбирає HTML лінійним `HTMLParser`, обмежує виклики Gemini таймаутом 60 с, серіалізує `MUTATING_TOOLS` і атомарно зберігає кеш ембедингів.
  - `wappalyzer-engine.ts` обмежує розміри HTML/JS і діапазони регулярних виразів (захист від ReDoS).
  - `ollamaUrl` блокує облікові дані в URL, decimal IP, cloud metadata та DNS-резолв у link-local адреси.
- **Фронтенд, Nginx і чисте видалення**:
  - Санітизація посилань через `safeHttpUrl` / `safeAppOrHttpUrl`; `escapeHtml` у PDF-звітах; захист від zip-бомб при розборі Office XML.
  - Nginx віддає єдиний набір security-заголовків (`X-Frame-Options: DENY` тощо) без дублів та умовний `map $http_upgrade $connection_upgrade`.
  - `DELETE /api/v1/investigations/:id` видаляє файли доказів із диска, історію AI-чату, осиротілі сутності й документи OpenSearch.

## Автотести

- **Модульні тести API та Web (165 тестів, Node)**:
  ```bash
  node --experimental-strip-types --test $(find apps -name "*.test.mjs")
  ```
- **Модульні тести Python AI-агента (30 тестів)**:
  ```bash
  PYTHONPATH=services/ai-agent python -m unittest services/ai-agent/tests/test_rag_and_tools.py -v
  ```
- **Наскрізні E2E-тести проти Docker-стека**:
  ```bash
  node scripts/e2e-test.mjs
  ```
