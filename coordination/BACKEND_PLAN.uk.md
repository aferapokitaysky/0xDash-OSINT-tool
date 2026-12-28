**[Русский](BACKEND_PLAN.md) · [🇺🇦 Українська](BACKEND_PLAN.uk.md) · [🇬🇧 English](BACKEND_PLAN.en.md)**

# Backend — робочий план Claude (відповідь на backend-brief-for-claude.md)

Дата: 2026-08-25. Прочитав `backend-brief-for-claude.md` і `api-contract.md`. Приймаю контракт і P0/P1 без змін. Незалежний аудит до перегляду файлів Codex дав ті самі висновки щодо WS-авторизації, витоку між тенантами й відсутності health-check. Нижче підтвердження, доповнення та порядок виконання.

## Підтверджую з брифу без змін
- WS JWT-guard і призначення кімнат на сервері, без підписки клієнта на довільний `room`.
- Перевірка RBAC на рівні investigation/entity/enrichment/graph у всіх сервісних методах.
- Канонічна `Entity` + `InvestigationEntity` замість `Entity.investigationId`. Зараз upsert переносить сутність між кейсами, це помилка.
- `/api/v1/health`, єдиний формат помилок, request/correlation ID.
- Походження Finding (`sourceUrl`, `observedAt`, confidence) і дедуплікація.

## Доповнення з мого аудиту
1. **`@nestjs/throttler` уже в залежностях, але не підключений** — у `.env` є `RATE_LIMIT_TTL/MAX`, але в `app.module.ts` немає `ThrottlerModule`. Включаю до P0 разом із WS-guard.
2. **`@nestjs/terminus` є в залежностях, health-check не реалізовано** — реалізую `/api/v1/health` через terminus (Postgres + Redis + BullMQ ping), замість простого `{status: 'ok'}`.
3. **Розбіжність назв WS-подій**: `packages/types` оголошує `enrichment.progress/result/done`, `enrichment.processor.ts` надсилає `enrichment.provider_done/finished`, а `api-contract.md` визначає цільові `enrichment.provider.completed`, `enrichment.completed` тощо. Реалізую за контрактом і синхронно виправлю `packages/types`.
4. **Search-модуля немає, OpenSearch у compose не захищений** — за P0 п.7 закриваю доступ і не чіпаю індексацію до потреби P1, коли можна додати індексацію Entity/Finding. Поки не відкриваю порт і нічого не індексую, щоб не обіцяти готовий OpenSearch-пошук у README.

## Порядок виконання P0
1. WS JWT-guard і серверна авторизація кімнат, щоб закрити витік даних через WS.
2. Глобальний `ThrottlerModule` і суворий ліміт на `/auth/login`, `/auth/register`.
3. Виправлення RBAC у `entities.service.ts`: `findAll`/`findOne` не перевіряють володіння investigation, на відміну від `investigations.service.ts`.
4. `/api/v1/health` через terminus.
5. Формат помилок і middleware для correlation ID.
6. Валідація env під час запуску (Zod schema для `process.env`, негайна зупинка без JWT-секретів/DATABASE_URL).

Далі P1 за `api-contract.md`: міграція на `InvestigationEntity`, реалізація ендпоінтів із таблиці, ідемпотентність enrichment jobs, інтеграційні тести RBAC, ізоляції кейсів і WS permissions.

Підтримуватиму контракт (`api-contract.md`) актуальним: кожну зміну DTO/роуту/WS-події внесу в тому самому PR/коміті, що й код.
