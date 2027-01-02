**[🇷🇺 Русский](overview.md) · [🇺🇦 Українська](../../uk/architecture/overview.md) · [🇬🇧 English](../../en/architecture/overview.md)**

# Архитектура 0xDash

## Обзор системы

**0xDash** построен как TypeScript + Python монорепозиторий (`pnpm workspaces` + `services/ai-agent`) с разделением на веб-интерфейс, API-сервер с фоновыми очередями обогащения и мониторинга, выделенный микросервис AI-агента и инфраструктурный слой в Docker Compose.

```mermaid
flowchart LR
  User["Аналитик (Браузер)"] --> Nginx["Nginx Reverse Proxy (:8080 / :8081)"]
  Nginx -->|"/"| Web["Next.js 14 Frontend (:3000)"]
  Nginx -->|"/api/*"| Api["NestJS API (:4000)"]
  Api --> PG["PostgreSQL 16 (Prisma)"]
  Api --> Redis["Redis 7 (BullMQ Queues)"]
  Api --> OS["OpenSearch 2"]
  Api --> AI["FastAPI AI Agent (:8001)"]
  AI --> LLM["Google Gemini / Ollama + BM25 RAG"]
  Redis --> Worker["Enrichment, Monitor & File Workers"]
  Worker --> Providers["53 OSINT Providers (Public APIs / Wappalyzer / DNS / TLS / TCP)"]
```

## Структура монорепозитория

```text
.
├── apps/
│   ├── api/                        # NestJS Backend
│   │   ├── prisma/                 # Схема БД и миграции Prisma
│   │   └── src/
│   │       ├── common/             # RBAC Guards, AccessControlService, Zod pipes, SSRF guards
│   │       └── modules/
│   │           ├── auth/           # JWT, Refresh-токены, 2FA/TOTP, профиль, сессии, seed-фраза
│   │           ├── investigations/ # Доски, сущности, граф, таймлайн, корреляции, cleanup, Pivot, Crypto Trace
│   │           ├── entities/       # Кросс-кейс реестр сущностей и досье
│   │           ├── providers/      # Реестр 48 OSINT-провайдеров, управление ключами и BullMQ воркер
│   │           ├── playbooks/      # Многошаговые OSINT-сценарии (Playbooks)
│   │           ├── ai/             # Шлюз к AI-агенту, retry Gemini 503/429, конфигурация моделей
│   │           ├── wallet-monitor/ # Мониторинг криптокошельков и лента новых переводов
│   │           ├── watchlists/     # Списки наблюдения (Watchlists) и система алертов
│   │           ├── evidence/       # Загрузка улик и синхронный EXIF/PDF/Office анализатор
│   │           ├── search/         # Полнотекстовый поиск OpenSearch и переиндексация
│   │           ├── activity/       # Журнал аудита действий пользователей
│   │           └── health/         # Healthcheck эндпоинты
│   └── web/                        # Next.js 14 App Router Frontend
│       └── src/
│           ├── app/                # Страницы (/, /investigations, /investigations/[id], /intelligence, /entities, /watchlists, /import, /logs, /settings, /login)
│           ├── components/
│           │   ├── dashboard/      # Сайдбар, папки/избранное, карточки досок, таймлайн, настройки
│           │   ├── whiteboard/     # Бесконечный холст, Unified Report Hub, osint-result-summary, EntityInspectorDrawer, AI Split Pane, Crypto Trace, 2D/3D карты, 3D граф, экспорт
│           │   └── ui/             # Базовые UI-примитивы (GlassSelect, кнопки, карточки)
│           └── lib/                # API-клиент, автодетектор IOC, провайдер-блоки, realtime BroadcastChannel
├── services/
│   └── ai-agent/                   # Python 3.12 + FastAPI автономный AI-агент (Gemini / Ollama + BM25 RAG)
├── packages/
│   ├── types/                      # Общие TypeScript-типы и Zod-схемы (@osint/types)
│   └── plugin-sdk/                 # Базовый класс BaseProvider, лимиты, SSRF-guard (@osint/plugin-sdk)
├── docs/                           # Подробная документация модулей
├── nginx/                          # Конфигурация reverse-proxy
├── scripts/                        # Сквозные E2E-тесты (e2e-test.mjs)
└── docker-compose.yml              # Полный стек из 7 контейнеров
```

## Инфраструктурные сервисы (`docker-compose.yml`)

| Сервис | Образ | Внутренний порт | Порт на хосте (по умолчанию) | Назначение |
|---|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | `80` | `${NGINX_PORT:-8080}` | Единая точка входа: `/` → `web`, `/api/` → `api` |
| `web` | `osint-web` (Node 20) | `3000` | `127.0.0.1:3000` | Next.js 14 standalone SSR/CSR фронтенд |
| `api` | `osint-api` (Node 20) | `4000` | `127.0.0.1:4000` | NestJS API + встроенные BullMQ воркеры |
| `ai-agent` | `osint-ai-agent` (Python 3.12) | `8001` | `127.0.0.1:8001` | FastAPI микросервис автономного AI-агента и RAG |
| `postgres` | `postgres:16-alpine` | `5432` | `${POSTGRES_PORT:-5432}` | Основная реляционная БД (пользователи, доски, сущности, графы, результаты, мониторы, watchlists) |
| `redis` | `redis:7-alpine` | `6379` | `${REDIS_PORT:-6379}` | Брокер очередей BullMQ (`enrichment`, `file-analysis`, мониторинг) |
| `opensearch` | `opensearch:2.17.1` | `9200` | `9200` | Полнотекстовая индексация и поиск |

## Жизненный цикл OSINT-проверки

1. Аналитик вручную нажимает **«Проверить»**, **«Pivot»**, **«Плейбук»**, **`+1 хоп`** или выбирает конкретный провайдер в ПКМ на карточке.
2. `POST /api/v1/entities/:id/enrichments` проверяет права доступа и ставит задачу в очередь Redis/BullMQ (`enrichment`).
3. `EnrichmentProcessor` выбирает подходящие активные провайдеры из `ProviderRegistry` (все или только запрошенные).
4. Каждый провайдер выполняет запрос через `BaseProvider.run()` с таймаутами и SSRF-защитой, возвращая `data`, `relatedEntities` и `riskSignals`.
5. Воркер сохраняет `ProviderResult`, создаёт `Finding` для сигналов риска и апсертит связанные сущности + `EntityRelation`.
6. `GET /api/v1/investigations/:id/graph` возвращает дедуплицированные результаты для корневых и связанных узлов. Фронтенд автоматически извлекает выжимку в `osint-result-summary.ts` (чипы на карточке сущности + единый сводный отчёт-хаб) и строит 2D/3D гео-карты при наличии координат.
