**[🇷🇺 Русский](../../ru/architecture/overview.md) · [🇺🇦 Українська](overview.md) · [🇬🇧 English](../../en/architecture/overview.md)**

# Архітектура 0xDash

## Огляд системи

**0xDash** побудовано як монорепозиторій TypeScript (`pnpm workspaces`) із вебінтерфейсом, API-сервером із чергами фонових перевірок, спільними пакетами типів/SDK та інфраструктурою в Docker Compose.

```mermaid
flowchart LR
  User["Аналітик (браузер)"] --> Nginx["Nginx Reverse Proxy (:8080 / :8081)"]
  Nginx -->|"/"| Web["Next.js 14 Frontend (:3000)"]
  Nginx -->|"/api/*"| Api["NestJS API (:4000)"]
  Api --> PG["PostgreSQL 16 (Prisma)"]
  Api --> Redis["Redis 7 (черги BullMQ)"]
  Api --> OS["OpenSearch 2"]
  Redis --> Worker["Обробники перевірок і файлів"]
  Worker --> Providers["24 OSINT-провайдери (публічні API / DNS / TLS / TCP)"]
```

## Структура монорепозиторію

```text
.
├── apps/
│   ├── api/                        # NestJS Backend
│   │   ├── prisma/                 # Схема БД і міграції Prisma
│   │   └── src/
│   │       ├── common/             # RBAC Guards, AccessControlService, перевірка Zod
│   │       └── modules/
│   │           ├── auth/           # JWT, refresh-токени, 2FA/TOTP, профіль, сесії, seed-фраза
│   │           ├── investigations/ # Дошки, сутності, граф, хронологія, кореляції, Pivot Playbooks
│   │           ├── entities/       # Міжкейсовий реєстр сутностей і досьє
│   │           ├── providers/      # Реєстр 24 OSINT-провайдерів і обробник BullMQ
│   │           ├── evidence/       # Завантаження доказів і синхронний аналіз EXIF/PDF/Office
│   │           ├── activity/       # Журнал дій користувачів
│   │           └── health/         # Маршрути перевірки стану
│   └── web/                        # Next.js 14 App Router Frontend
│       └── src/
│           ├── app/                # Сторінки (/, /investigations, /investigations/[id], /intelligence, /entities, /import, /logs, /settings, /login)
│           ├── components/
│           │   ├── dashboard/      # Бічна панель, папки/обране, картки дошок, вікно налаштувань
│           │   ├── whiteboard/     # Нескінченне полотно, геометрія, 2D/3D карти, 3D граф, експорт
│           │   └── ui/             # Базові UI-компоненти (GlassSelect, кнопки, картки)
│           └── lib/                # API-клієнт, автовизначення типів IOC, утиліти папок
├── packages/
│   ├── types/                      # Спільні типи TypeScript і схеми Zod (@osint/types)
│   └── plugin-sdk/                 # Базовий клас BaseProvider (@osint/plugin-sdk)
├── docs/                           # Документація модулів
├── nginx/                          # Конфігурація зворотного проксі
├── scripts/                        # Наскрізні E2E-тести (e2e-test.mjs)
└── docker-compose.yml              # Повний стек контейнерів
```

## Інфраструктурні сервіси (`docker-compose.yml`)

| Сервіс | Образ | Внутрішній порт | Порт хоста (типовий) | Призначення |
|---|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | `80` | `${NGINX_PORT:-8080}` | Єдина точка входу, проксі `/` → `web` і `/api/` → `api` |
| `web` | `osint-web` (Node 20) | `3000` | `3000` | Next.js 14 standalone SSR/CSR фронтенд |
| `api` | `osint-api` (Node 20) | `4000` | `4000` | NestJS API та вбудовані обробники BullMQ |
| `postgres` | `postgres:16-alpine` | `5432` | `${POSTGRES_PORT:-5432}` | Основна реляційна БД (користувачі, дошки, сутності, графи, результати) |
| `redis` | `redis:7-alpine` | `6379` | `${REDIS_PORT:-6379}` | Брокер черг BullMQ (`enrichment`, `file-analysis`) |
| `opensearch` | `opensearch:2.17.1` | `9200` | `9200` | Повнотекстова індексація та пошук |

## Життєвий цикл OSINT-перевірки

1. Аналітик вручну натискає **«Перевірити»**, **«Pivot»** або вибирає провайдера в контекстному меню картки.
2. `POST /api/v1/entities/:id/enrichments` перевіряє права й додає завдання до черги Redis/BullMQ (`enrichment`).
3. `EnrichmentProcessor` вибирає відповідних активних провайдерів із `ProviderRegistry` (усіх або лише запитаних).
4. Кожен провайдер виконує запит через `BaseProvider.run()` і повертає `data`, `relatedEntities` та `riskSignals`.
5. Обробник зберігає `ProviderResult`, створює `Finding` для сигналів ризику та додає або оновлює пов’язані сутності й `EntityRelation`.
6. `GET /api/v1/investigations/:id/graph` повертає результати без дублікатів (останній результат кожного провайдера) для кореневих **і пов’язаних** вузлів. Дошка автоматично створює картки результатів і 2D/3D геокарти.
