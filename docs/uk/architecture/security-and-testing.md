**[🇷🇺 Русский](../../ru/architecture/security-and-testing.md) · [🇺🇦 Українська](security-and-testing.md) · [🇬🇧 English](../../en/architecture/security-and-testing.md)**

# Безпека й тестування 0xDash

## Модель безпеки

### 1. Автентифікація та контроль доступу (RBAC)
- **JWT і ротація refresh-токенів**: короткотривалі access-токени та збережені refresh-токени з переглядом і відкликанням активних сесій.
- **2FA / TOTP**: підтримка двофакторної автентифікації та генерації seed-фрази відновлення.
- **RBAC і доступ до окремих записів**: `RolesGuard` перевіряє ролі `ADMIN`, `ANALYST`, `VIEWER`, а `AccessControlService` фільтрує доступ до дошок, сутностей, доказів і міжкейсових збігів. Аналітик не бачить чужих закритих розслідувань.

### 2. Захист від SSRF в активних мережевих провайдерах
Усі провайдери, що безпосередньо підключаються до цільових хостів (`http-headers`, `ssl-cert`, `port-scan`, `web-tech-trackers`, `well-known-recon`), мають багаторівневий захист від SSRF.
- Дозволені лише схеми `http:` і `https:`.
- Блокуються `localhost`, `.local`, `.internal` та однокомпонентні внутрішні імена Docker (`postgres`, `redis`, `opensearch`, `api`, `web`, `nginx`).
- Попереднє DNS-визначення (`dns.promises.lookup(..., { all: true })`) блокує такі адреси.
  - Loopback (`127.0.0.0/8`, `::1`).
  - Приватні мережі RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
  - Link-local і cloud metadata (`169.254.0.0/16`, `fe80::/10`).
  - CGNAT (`100.64.0.0/10`), ULA (`fc00::/7`) і `0.0.0.0` / `::`.
- HTTP-перенаправлення обробляються вручну (`redirect: 'manual'`, максимум 3 переходи), кожен `Location` повторно перевіряється на SSRF.
- Усі мережеві виклики мають суворі тайм-аути (`AbortSignal.timeout` / `socket.setTimeout`).

### 3. Безпечна обробка файлів та експортів
- **Захист від ZIP-бомб**: під час розбору `docProps/core.xml` в Office-документах (`file-metadata.util.ts`) перевіряються розміри стиснених і розпакованих даних. `inflateRawSync` має ліміт `maxOutputLength: 524_288` (512 КБ), а загальний розмір файлу обмежено 10 МБ.
- **Захист від XSS під час експорту HTML/PDF**: усі користувацькі рядки (назва дошки, індикатори, нотатки) екрануються через `escapeHtml` і відкриваються в ізольованому Blob URL з `noopener,noreferrer`.
- **Захист від DoS у Pivot Playbook**: автоматичний каскад збагачення обмежений п’ятьма вузлами за запуск.

---

## Автоматичне тестування

### Модульні тести (23 тести, вбудований тестовий рушій Node)
Docker не потрібен, виконуються приблизно за 150 мс.

```bash
node --experimental-strip-types --test \
  apps/api/src/modules/evidence/file-metadata.util.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-geometry.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-export.test.mjs
```

Покривають.
- Розбір JPEG EXIF і GPS, PDF Info dictionary та Office DOCX `docProps/core.xml`.
- Геометрія карток, чотирьох ручок, кривих Безьє, виділення рамкою та видалення дублікатів ребер.
- Виділення IOC з тексту, OSINT Query Builder, аналіз графа (найкоротший шлях BFS, центральність вузлів, радіальне/кластерне/Tidy розташування), відстань Haversine і час у дорозі.
- Генерація Markdown-звіту, STIX 2.1 bundle та XSS-екранування HTML-звіту.

### Наскрізні E2E-тести (`scripts/e2e-test.mjs`, 11 сценаріїв)
Перевіряють запущений стек через Nginx (`http://localhost:8081`).

```bash
node scripts/e2e-test.mjs
```

Кроки перевірки: healthcheck API → авторизація → створення дошки → прив’язування сутностей → запуск збагачення → збереження/повторне завантаження повного стану дошки → перевірка `evidence`/`timeline`/`activity`/`providers` → оновлення папок/обраного (`PATCH`) → SSR-маршрути через Nginx → профіль/сесії/seed-фраза → видалення тестової дошки.
