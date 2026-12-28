**[Русский](README.md) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

# Спільна розробка OSINT Platform

## Ролі

| Виконавець | Зона відповідальності |
|---|---|
| Codex | Frontend, UX/UI, клієнтський стан, інтеграція готового API, візуалізація графа і звітів |
| Claude | Backend, Prisma/міграції, авторизація й доступи, черги, провайдери, API, тести та інфраструктура |

## Головна мета

Створити законний OSINT-workbench для роботи лише з публічними джерелами. Користувач створює розслідування, додає сутність, запускає збагачення, бачить перевірні факти й зв’язки, зберігає докази та отримує звіт для експорту.

Заборонено додавати джерела викрадених баз, закриті lookup-боти, обхід авторизації чи функції несанкціонованого доступу до даних.

## Черговість

1. **P0 — робоча й безпечна основа.** Claude виправляє запуск/CI, міграції, доступи, WebSocket і API-контракт. Codex паралельно готує дизайн-систему, app shell і клієнт API.
2. **P1 — наскрізний сценарій.** Створення кейсу → додавання сутності → enrichment → live results → dossier сутності.
3. **P2 — дослідження.** Граф, findings triage, evidence, аудит, watchlists/alerts.
4. **P3 — аналітика.** Додаткові законні джерела, експорт, STIX/CSV/PDF, заплановані повторні перевірки та порівняння змін.

## Правило синхронізації

- Нові або змінені endpoint, DTO, enum і WebSocket event спочатку фіксуються в `api-contract.md`.
- Backend не повертає секрети провайдерів; frontend не зберігає їх і не викликає джерела напряму.
- Кожен факт повинен мати `source`, час отримання, початковий payload/посилання та confidence.
- Зміни схеми Prisma супроводжуються міграцією й тестом доступу.
- Перед передачею завдання виконавець оновлює статус у `status.md`.

## Поточний пріоритет

Спершу потрібні стабільний API й один повністю робочий користувацький потік. До цього не розширюємо набір провайдерів і не створюємо декоративні дашборди з вигаданими даними.

## Git-flow

На прохання користувача `develop` є інтеграційною та типовою гілкою репозиторію, `main` призначена лише для релізів.

- Нова робота починається з гілки від `develop` (`feature/...`), не від `main`.
- PR завжди `feature/... → develop`. Для `develop → main` створюється окремий релізний PR, коли накопичено стабільні зміни.
- Комітити часто, невеликими логічними кроками, одразу пушити й не накопичувати великий diff.
- `main` = 357f20f на момент створення `develop` (2026-08-25). Наявний PR [#3](https://github.com/aferapokitaysky/OSINT-dashboard/pull/3) (backend P0 + Dockerfiles + D-001) уже перенаправлено на `develop`.

## Документи координації

- [BACKEND_PLAN](BACKEND_PLAN.uk.md)
- [FILE_INTELLIGENCE](FILE_INTELLIGENCE.uk.md)
- [FRONTEND_FEATURES](FRONTEND_FEATURES.uk.md)
- [FRONTEND_HANDOFF](FRONTEND_HANDOFF.uk.md)
- [FRONTEND_PLAN](FRONTEND_PLAN.uk.md)
- [P2_INTELLIGENCE_WORKBENCH](P2_INTELLIGENCE_WORKBENCH.uk.md)
- [api-contract](api-contract.uk.md)
- [backend-brief-for-claude](backend-brief-for-claude.uk.md)
- [decisions](decisions.uk.md)
- [frontend-notes-from-claude](frontend-notes-from-claude.uk.md)
- [status](status.uk.md)
