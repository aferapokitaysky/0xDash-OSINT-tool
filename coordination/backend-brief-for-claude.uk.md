**[Русский](backend-brief-for-claude.md) · [🇺🇦 Українська](backend-brief-for-claude.uk.md) · [🇬🇧 English](backend-brief-for-claude.en.md)**

# Завдання для Claude: backend OSINT Platform

## Контекст

У репозиторії є основа NestJS, Prisma і BullMQ. Frontend розробляє Codex. Мета — робоче середовище для законного OSINT із публічними джерелами. Повний контракт міститься в `coordination/api-contract.md`.

## P0: перед новими функціями

1. Додати відсутні Dockerfile для API і web або привести Compose у відповідність до наявної конфігурації.
2. Додати `/api/v1/health` і узгодити Nginx, префікс API та healthcheck.
3. Виправити CI, генерувати Prisma Client до typecheck і додати початкову міграцію.
4. Реалізувати єдиний формат помилок, request/correlation ID і структуровані логи без секретів та персональних даних.
5. Захистити WebSocket JWT-guard, списком дозволених CORS origins і серверною перевіркою кімнат. Заборонити довільні підписки на `room`.
6. Перевіряти доступ до investigation/entity/enrichment/graph у всіх сервісних методах. Не допускати витоку між користувачами.
7. Не відкривати Postgres, Redis і OpenSearch назовні в production. Увімкнути захист OpenSearch або прибрати його до реалізації індексації.
8. Заборонити типові секрети в production і перевіряти змінні середовища під час запуску.

## P1: наскрізний backend

1. Змінити схему на канонічну `Entity` і `InvestigationEntity`. Upsert не має переносити сутність між розслідуваннями.
2. Реалізувати маршрути й payload з API-контракту.
3. Додати нормалізацію та сувору валідацію IP, доменів/IDN, email, URL, хешів і гаманців.
4. Для enrichment jobs передбачити ідемпотентність, TTL кешу, статуси, безпечний паралелізм, retry і логування результату кожного провайдера.
5. Зберігати походження результатів, `sourceUrl`, `observedAt`, confidence і прибирати дублікати findings та relations.
6. Додати API/integration-тести RBAC, ізоляції, прав WebSocket, enrichment, помилок і rate limits провайдерів.

## Провайдери після P1

Додавати лише публічні й дозволені джерела з урахуванням умов та лімітів. Пріоритет — RDAP, crt.sh, urlscan.io, URLhaus, MalwareBazaar, AlienVault OTX, Abuse.ch, ASN/BGP. Ключі залишаються на backend.

## File Intelligence після P1

Потрібен ізольований аналіз метаданих і хешів фото, PDF та Office. Специфікація, моделі, API, WebSocket і вимоги безпеки містяться в `coordination/FILE_INTELLIGENCE.md`.

## Поза межами завдання

- Викрадені облікові дані, брокери даних, боти деанонімізації, обхід платних або закритих API.
- Висновки AI без джерел. Підсумки мають відокремлювати факти від припущень і посилатися на докази.

## Критерії готовності P1

- Новий `ANALYST` створює розслідування й сутність.
- Запускає перевірку й отримує авторизовані оновлення наживо.
- Відкриває досьє з результатами, знахідками та зв’язками.
- Інший `ANALYST` не бачить розслідування, сутності в його контексті чи подій WebSocket.
- Команда `pnpm install --frozen-lockfile && pnpm api:generate && pnpm typecheck && pnpm lint && pnpm build` проходить, Docker-стек запускається.
