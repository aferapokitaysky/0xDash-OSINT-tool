**[🇷🇺 Русский](reference.md) · [🇺🇦 Українська](../../uk/api/reference.md) · [🇬🇧 English](../../en/api/reference.md)**

# Справочник REST API 0xDash

Базовый префикс всех эндпоинтов: `/api/v1`.  
Интерактивная OpenAPI / Swagger документация доступна по адресу `/docs` (в dev-режиме или при `ENABLE_SWAGGER=true`).

Все защищённые маршруты требуют заголовок `Authorization: Bearer <accessToken>` и проверяются через RBAC (`ADMIN`, `ANALYST`, `VIEWER`) и `AccessControlService`.

---

## Аутентификация и профиль (`/api/v1/auth`)

| Метод | Путь | Роли | Описание |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Регистрация нового пользователя |
| `POST` | `/auth/login` | Public | Вход по `email`, `password` и опциональному `totpCode` → `accessToken`, `refreshToken` |
| `POST` | `/auth/refresh` | Public | Обновление пары токенов по `refreshToken` |
| `POST` | `/auth/logout` | Auth | Отзыв текущего `refreshToken` |
| `GET` | `/auth/me` | Auth | Профиль текущего пользователя и статистика (доски, сущности, связи) |
| `PATCH` | `/auth/profile` | Auth | Обновление отображаемого имени (`displayName`) |
| `POST` | `/auth/change-password` | Auth | Смена пароля (с проверкой текущего) |
| `POST` | `/auth/seed-phrase` | Auth | Генерация 12-словной seed-фразы восстановления |
| `GET` | `/auth/sessions` | Auth | Список активных сессий (refresh-токенов) |
| `POST` | `/auth/sessions/revoke-others` | Auth | Завершение всех остальных сессий |

---

## Расследования / Доски (`/api/v1/investigations`)

| Метод | Путь | Роли | Описание |
|---|---|---|---|
| `GET` | `/investigations` | All | Список доступных досок со счётчиками сущностей и улик |
| `POST` | `/investigations` | ADMIN, ANALYST | Создание новой доски (`title`, `description`, `tags`) |
| `GET` | `/investigations/:id` | All | Детали расследования |
| `PATCH` | `/investigations/:id` | ADMIN, ANALYST | Переименование, описание, теги папок/избранного (`folder:*`, `fav`), статус |
| `DELETE` | `/investigations/:id` | ADMIN, ANALYST | Удаление доски вместе с файлами улик, AI-чатом, осиротевшими сущностями и записями поиска |
| `GET` | `/investigations/:id/entities` | All | Список сущностей, привязанных к доске |
| `POST` | `/investigations/:id/entities` | ADMIN, ANALYST | Создание/привязка сущности (`kind`, `value`, `notes`) |
| `DELETE` | `/investigations/:id/entities/:entityId` | ADMIN, ANALYST | Отвязка сущности от доски |
| `GET` | `/investigations/:id/graph` | All | Полный граф доски: узлы (с дедуплицированными `results` и `findings`), рёбра и оверлей (`positions`, `notes`, `maps`, `manualEdges`, `clusters`, `strokes`, `snapshots`) |
| `GET` | `/investigations/:id/graph/computed` | All | Серверно вычисленные метрики графа |
| `POST` | `/investigations/:id/graph` | ADMIN, ANALYST | Сохранение состояния оверлея доски |
| `GET` | `/investigations/:id/timeline` | All | Хронология событий расследования |
| `GET` | `/investigations/:id/correlations` | All | Кросс-кейс корреляции: пересечения сущностей с другими доступными досками |
| `POST` | `/investigations/:id/correlate-hidden` | ADMIN, ANALYST | Поиск скрытых и косвенных связей между объектами доски |
| `POST` | `/investigations/:id/cleanup` | ADMIN, ANALYST | Smart Cleanup: очистка пустых, шумных или дублирующихся узлов |
| `POST` | `/investigations/:id/pivot/:entityId` | ADMIN, ANALYST | Pivot: постановка в очередь обогащения сущности и её ближайших соседей |
| `POST` | `/investigations/:id/crypto/trace` | ADMIN, ANALYST | Трассировка криптопереводов (`entityId`, `chain`, `direction`, `depth` 1–3, `minAmount`, `limit`, `stopAtKnown`) с авто-привязкой связанных кошельков |

---

## Сущности, провайдеры и плейбуки (`/api/v1/entities`, `/api/v1/providers`, `/api/v1/playbooks`)

| Метод | Путь | Роли | Описание |
|---|---|---|---|
| `GET` | `/entities` | All | Кросс-кейс реестр сущностей (`?investigationId=&q=&kind=&cursor=&limit=`) |
| `GET` | `/entities/:id` | All | Полное досье сущности (результаты, риски, входящие/исходящие связи) |
| `PATCH` | `/entities/:id` | ADMIN, ANALYST | Редактирование значения, типа и заметок сущности |
| `DELETE` | `/entities/:id` | ADMIN, ANALYST | Удаление сущности из реестра (с проверкой прав доступа) |
| `DELETE` | `/entities/orphans` | ADMIN | Очистка «висячих» сущностей, не связанных ни с одной активной доской |
| `POST` | `/entities/:id/enrichments` | ADMIN, ANALYST | Запуск OSINT-проверки (`{ providers?: string[], forceRefresh?: boolean }`) |
| `GET` | `/enrichments/:jobId` | ADMIN, ANALYST | Статус фоновой задачи обогащения BullMQ |
| `GET` | `/providers` | All | Список всех 53 провайдеров, их статус `enabled`, маски ключей и поддерживаемые типы |
| `PUT` | `/providers/:name/key` | ADMIN | Сохранение (AES-256-GCM) и горячая активация API-ключа провайдера |
| `DELETE` | `/providers/:name/key` | ADMIN | Удаление сохранённого пользовательского API-ключа провайдера |
| `GET` | `/playbooks` | All | Список доступных OSINT-плейбуков (пошаговых сценариев) |
| `POST` | `/playbooks/investigations/:investigationId/run` | ADMIN, ANALYST | Запуск выбранного плейбука по сущности в рамках расследования |

---

## AI-аналитик и автономный агент (`/api/v1/ai`)

| Метод | Путь | Роли | Описание |
|---|---|---|---|
| `GET` | `/ai/status` | All | Статус подключения к `services/ai-agent`, активный провайдер (Gemini/Ollama) и модель |
| `GET` | `/ai/models` | All | Список доступных LLM-моделей |
| `POST` | `/ai/models/probe` | ADMIN | Живая проверка Gemini API-ключа и получение списка доступных моделей (без сохранения) |
| `PUT` | `/ai/config` | ADMIN | Сохранение конфигурации Gemini / Ollama в зашифрованном хранилище |
| `DELETE` | `/ai/config` | ADMIN | Сброс пользовательской конфигурации AI к настройкам по умолчанию |
| `GET` | `/ai/investigations/:id/chat` | All | Загрузка сохранённой истории чата AI-аналитика для доски |
| `PUT` | `/ai/investigations/:id/chat` | ADMIN, ANALYST | Сохранение истории чата AI-аналитика для доски |
| `DELETE` | `/ai/investigations/:id/chat` | ADMIN, ANALYST | Очистка сохранённой истории чата AI для доски |
| `POST` | `/ai/investigations/:id/progress` | Internal | Трансляция промежуточного шага AI-агента по WebSocket |
| `POST` | `/ai/investigations/:id/analyze` | ADMIN, ANALYST | Быстрый AI-анализ текущего графа и закреплённых карточек |
| `POST` | `/ai/investigations/:id/agent` | ADMIN, ANALYST | Запуск автономного AI-агента (43 инструмента, до 16 итераций, возврат сводки и `nextSteps`) |

---

## Мониторинг кошельков и Watchlists (`/api/v1/investigations/:id/wallet-monitors`, `/api/v1/watchlists`, `/api/v1/alerts`)

| Метод | Путь | Роли | Описание |
|---|---|---|---|
| `POST` | `/investigations/:investigationId/wallet-monitors` | ADMIN, ANALYST | Постановка криптокошелька на мониторинг транзакций |
| `GET` | `/investigations/:investigationId/wallet-monitors` | All | Список отслеживаемых кошельков на доске |
| `GET` | `/investigations/:investigationId/wallet-monitors/:monitorId/transfers` | All | Лента зафиксированных переводов по отслеживаемому кошельку |
| `POST` | `/investigations/:investigationId/wallet-monitors/:monitorId/rescan` | ADMIN, ANALYST | Принудительное пересканирование истории кошелька |
| `GET` | `/investigations/:investigationId/wallet-monitors/:monitorId/utxos` | All | Снимок текущих UTXO Bitcoin-кошелька |
| `GET` | `/investigations/:investigationId/wallet-monitors/:monitorId/transfers/:transferId/price` | All | Историческая цена актива на момент транзакции (DeFiLlama) |
| `POST` | `/investigations/:investigationId/wallet-monitors/:monitorId/transfers/:transferId/graph` | ADMIN, ANALYST | Вынос транзакции и её входов/выходов на граф расследования |
| `DELETE` | `/investigations/:investigationId/wallet-monitors/:monitorId` | ADMIN, ANALYST | Остановка мониторинга кошелька |
| `GET` | `/watchlists` | All | Список всех Watchlists пользователя |
| `POST` | `/watchlists` | ADMIN, ANALYST | Создание нового Watchlist |
| `PATCH` | `/watchlists/:id` | ADMIN, ANALYST | Редактирование Watchlist |
| `DELETE` | `/watchlists/:id` | ADMIN, ANALYST | Удаление Watchlist |
| `GET` | `/alerts` | All | Лента сработавших алертов мониторинга |
| `PATCH` | `/alerts/:id` | ADMIN, ANALYST | Обновление статуса алерта (прочитан / закрыт) |

---

## Улики, файловый OSINT, поиск и аудит

| Метод | Путь | Роли | Описание |
|---|---|---|---|
| `GET` | `/investigations/:id/evidence` | All | Список загруженных улик по доске |
| `POST` | `/investigations/:id/evidence/files` | ADMIN, ANALYST | Асинхронная загрузка файла-улики в очередь `file-analysis` |
| `POST` | `/investigations/:id/file-intel` | ADMIN, ANALYST | Синхронный OSINT-анализ файла (`multipart/form-data`, до 10 МБ): SHA-256/MD5, EXIF+GPS, PNG, PDF, DOCX/XLSX/PPTX |
| `GET` | `/evidence/:id` | All | Детали отдельной улики |
| `POST` | `/evidence/:id/analyze` | ADMIN, ANALYST | Повторный запуск анализа файла-улики |
| `GET` | `/search` | All | Полнотекстовый поиск OpenSearch по сущностям, расследованиям и результатам |
| `POST` | `/search/reindex` | ADMIN | Полная переиндексация OpenSearch |
| `GET` | `/activity` | All | Глобальный журнал аудита действий пользователя |
| `GET` | `/health` | Public | Проверка готовности API, БД и Redis |
