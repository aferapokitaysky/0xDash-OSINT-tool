**[🇷🇺 Русский](ai-agent.md) · [🇺🇦 Українська](../../uk/features/ai-agent.md) · [🇬🇧 English](../../en/features/ai-agent.md)**

# Автономный AI-агент (43 инструмента) и Живой AI-журнал 0xDash

В **0xDash** встроен полноценный OSINT AI-аналитик, работающий через выделенный Python-микросервис `services/ai-agent` (FastAPI) и шлюз `apps/api/src/modules/ai`.

---

## Возможности AI-агента

- **43 встроенных OSINT-инструмента (`services/ai-agent/app/tools.py`)**:
  - **Управление доской и графом**: добавление/обновление/удаление сущностей (`add_entity_to_board`, `update_entity_card`, `remove_board_item` с защитой `analyst-pad`), связи, кластеры, цвета, уровни уверенности, гео-карты, текстовые справки, раскладка и перемещение карточек, управление видимостью, Smart Cleanup, обновление метаданных расследования (`update_investigation_details`).
  - **Глубокий OSINT и обогащение**: `investigate_entity_deep` (покрывает все 12 типов сущностей, включая `ASN` и `HASH`, с учётом активных провайдеров), массовое обогащение доски, Pivot, Playbooks, поиск скрытых корреляций, извлечение IOC, защищённый веб-поиск (`web_search_osint`) и безопасное чтение веб-страниц (`fetch_webpage_osint`).
  - **Крипто-аналитика и мониторинг**: трассировка потоков (`trace_crypto_wallet`), запуск/управление мониторингом кошельков (`start_wallet_monitor`, `manage_wallet_monitor` — `stop`/`rescan`/`utxos`/`price`), добавление транзакции на граф.
  - **Watchlists и алерты**: просмотр, создание, изменение, удаление правил наблюдения и триаж алертов (`list_watchlists_and_alerts`, `create_watchlist_rule`, `manage_watchlist_rule`, `triage_alert`).
- **Автономный цикл расследования (до 16 шагов)**:
  - Пошаговое выполнение с трансляцией живого прогресса по WebSocket (`POST /api/v1/ai/investigations/:id/progress`).
  - Персистентная история чата по каждой доске (`GET/PUT/DELETE /api/v1/ai/investigations/:id/chat`), сохраняемая между перезагрузками страницы.
  - Структурированная сводка, живой **AI-журнал (`ai-report`)** и кликабельные **`nextSteps`**.
- **Google Gemini + локальная Ollama + Hybrid RAG**:
  - Основной движок — **Google Gemini** (`gemini-2.5-flash` по умолчанию, `google-genai` SDK) с автоматическим retry/fallback при HTTP `429`/`503` и жёсткими таймаутами (60 с на вызов).
  - В `/settings` доступна кнопка **Google AI Studio**, живая проверка ключа (`POST /api/v1/ai/models/probe`) и выбор актуальной модели.
  - **Ollama** — локальный режим без отправки данных во внешние API (с проверкой URL от cloud-metadata SSRF).
  - **Hybrid Vector + BM25 RAG** (`services/ai-agent/app/rag.py`): семантический поиск + BM25 с полной поддержкой кириллицы и атомарным кэшированием эмбеддингов.

---

## Настройка AI в интерфейсе и `.env`

Настройки моделей и ключей доступны на странице **`/settings`** (только для `ADMIN`, ключи шифруются AES-256-GCM) и через `.env`:

| Переменная `.env` | Описание |
|---|---|
| `AI_AGENT_URL` | Внутренний адрес FastAPI-сервиса (в Docker: `http://ai-agent:8001`) |
| `AI_AGENT_INTERNAL_SECRET` | Общий секрет между `api` и `ai-agent` |
| `GEMINI_API_KEY` | API-ключ Google Gemini (можно задать и в `/settings`) |
| `GEMINI_MODEL` | Модель Gemini по умолчанию (`gemini-2.5-flash`) |
| `OLLAMA_URL` | Адрес локального сервера Ollama (опционально) |
| `OLLAMA_MODEL` | Локальная модель Ollama (опционально) |

Правила поведения и безопасности агента описаны в [services/ai-agent/AGENT.md](../../../services/ai-agent/AGENT.md).
