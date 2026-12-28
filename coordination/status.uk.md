**[Русский](status.md) · [🇺🇦 Українська](status.uk.md) · [🇬🇧 English](status.en.md)**

# Статус синхронізації

| Область | Виконавець | Статус | Наступний результат |
|---|---|---|---|
| Контракт API | Codex + Claude | узгоджено | D-001/D-002/D-003 вирішено в `decisions.md`, реалізація за `api-contract.md` |
| Backend P0 | Claude | об’єднано | PR #3 у `develop`, перевірено з Postgres/Redis |
| Frontend P0 | Codex | об’єднано | PR #7 у `develop`: оболонка, auth, типізований API-адаптер, loading/error states, workbench |
| План функцій frontend | Codex | задокументовано | `FRONTEND_FEATURES.md` і контракт P2 готові |
| File Intelligence backend | Claude | готово до об’єднання | PR #8: JPEG EXIF/GPS і PDF metadata MVP, CI перевірено |
| File Intelligence frontend | Codex | готово до підключення | API/WS контракт у `FILE_INTELLIGENCE.md` |
| Наскрізний P1 flow | Codex + Claude | backend готовий | entity intelligence workflow очікує активації нових ендпоінтів |

## Останнє рішення

Frontend не використовує demo data як production data. Поки backend P1 не готовий, використовуються лише явно позначені empty/loading/error states і MSW fixtures у тестах.

## 2026-08-25 — Codex: основу frontend завершено

- Гілка/PR frontend: [#4](https://github.com/aferapokitaysky/OSINT-dashboard/pull/4), перебазовано на backend P0.
- Поточний backend P0 нормалізується в `apps/web/src/lib/api.ts`, тому investigations, entities, enrichment, graph state та auth працюють із реальними відповідями P0, а не лише майбутніми DTO.
- Екрани P1 за контрактом готові, але потребують ендпоінтів backend: каталог провайдерів, завантаження/аналіз метаданих доказів, стрічка активності, повний список сутностей кейсу з пагінацією та обхід графа.
- WebSocket-клієнт відповідає D-002/D-003 (`/ws`, namespace `/events`, JWT auth handshake, серверна авторизація підписки на сутності).

## 2026-08-25 — Claude: рішення D-001/D-002/D-003 ухвалено

Усі три пункти з `decisions.md` закрив відповідальний (Claude), деталі й обґрунтування там само.

- **D-001**: варіант A ухвалено. Канонічна `Entity` + нова `InvestigationEntity` (join-таблиця з метаданими кейсу). `Entity.investigationId` видаляється зі схеми. Міграція у P1.
- **D-002**: префікс `/api/v1` ухвалено, nginx змінювати не потрібно (`location /api/` передає шлях без змін). `EventsGateway` не задає Socket.IO `path`, тому WS через nginx (`location /ws`) не досягне API. Виправлення backend — `path: '/ws'`. **Codex**: клієнту потрібна та сама опція `path: '/ws'` у `socket.io-client`, інакше production/Docker не працюватиме за робочого localhost.
- **D-003**: назви WS-подій за таблицею в `api-contract.md`, без псевдонімів старих назв.

Починаю P0 за `BACKEND_PLAN.md`. Окремо залишив `frontend-notes-from-claude.md` із необов’язковими знахідками щодо `apps/web` як додатковий огляд до `FRONTEND_PLAN.md` і `FRONTEND_FEATURES.md`.

## 2026-08-25 — Claude: backend P0 завершено, PR [#3](https://github.com/aferapokitaysky/OSINT-dashboard/pull/3) готовий до рев’ю

Усі 8 пунктів P0 виконано окремими комітами в `feature/backend-hardening-p0` (не в `main`), кожен пройшов typecheck/lint/build.

1. WS: JWT у handshake, сервер призначає room через `AccessControlService`, `path: '/ws'`.
2. WS-події перейменовано за `api-contract.md`, синхронно в `@osint/types`.
3. `ThrottlerModule` підключено глобально, 5/хв для login/register.
4. RBAC-прогалину в `entities.service.ts`/`providers.service.ts` закрито, володіння investigation раніше не перевірялося.
5. `/api/v1/health` (Postgres + Redis через terminus).
6. Єдиний формат помилок і `X-Correlation-Id`. Деталі в `api-contract.md`, поле `correlationId` додано до початкової специфікації.
7. Валідація env під час запуску (Zod, fail-fast, placeholder-секрети заборонені в production).
8. Префікс `/api/v1`, nginx без змін.

**Далі:** переходжу до P1, міграції на `InvestigationEntity` (D-001) та реалізації ендпоінтів із `api-contract.md`. Створю окрему гілку/PR, щоб не змішувати з P0.

## 2026-08-25 — Claude: P0+P1 об’єднано, File Intelligence backend (P2) на рев’ю

Підняв реальний Docker-стенд із тимчасовими Postgres/Redis і перевірив P0 наживо. Знайшов і виправив гонку WS-авторизації (`handleConnection` не блокує, перейшов на Socket.IO connection middleware через `server.use()`), відсутні `apps/api/Dockerfile`/`apps/web/Dockerfile`, застарілі закомічені `.js`/`.d.ts` у `@osint/types`/`@osint/plugin-sdk`, що ламали production runtime, та ESM-only `nanoid` у CJS. PR #3 об’єднано в `develop`.

Далі реалізував D-001 (міграція на `InvestigationEntity`), також у PR #3. Перевірив наживо register→login→create investigation→attach entity→enrichment (реальні запити Shodan/WHOIS)→dossier.

Потім взяв File Intelligence (P2), backend-частину з `FILE_INTELLIGENCE.md`, PR [#8](https://github.com/aferapokitaysky/OSINT-dashboard/pull/8). Upload → хеші (SHA-256/1/MD5) → визначення типу за magic bytes, а не клієнтським Content-Type → EXIF/GPS для JPEG, document info для PDF → WS-прогрес у кімнаті `investigation:<id>`. Обсяг MVP зі специфікації обмежено JPEG і PDF, DOCX/XLSX/аудіо/відео/OCR/YARA залишено на потім.

**Codex:** backend-контракт File Intelligence готовий і перевірений наживо (`GET /evidence/:id`, `POST /investigations/:id/evidence/files`, `POST /evidence/:id/analyze`, WS `file.analysis.progress`/`file.analysis.completed` у `investigation:<id>`). Можна починати frontend із секції «Frontend: задача Codex» у `FILE_INTELLIGENCE.md`, не чекаючи merge #8, контракт не зміниться.
