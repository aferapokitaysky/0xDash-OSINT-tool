**[🇷🇺 Русский](../../ru/features/ai-agent.md) · [🇺🇦 Українська](ai-agent.md) · [🇬🇧 English](../../en/features/ai-agent.md)**

# Автономний AI-агент (43 інструменти) та Живий AI-журнал

**0xDash** містить окремий Python FastAPI-мікросервіс (`services/ai-agent`), що працює через шлюз `apps/api/src/modules/ai` із повним дотриманням RBAC/ACL.

## Можливості

- **43 OSINT-інструменти (`services/ai-agent/app/tools.py`)**:
  - **Дошка та граф**: додавання/оновлення/видалення сутностей (`remove_board_item` захищає особисті нотатки `analyst-pad`), зв’язки, кластери, кольори, рівні впевненості, геокарти, текстові довідки, авторозташування й переміщення карток, Smart Cleanup, оновлення деталей розслідування.
  - **Глибокий OSINT**: `investigate_entity_deep` для всіх 12 типів сутностей (включно з `ASN` і `HASH`), масове збагачення дошки, Pivot, Playbooks, приховані кореляції, витяг IOC, захищений `web_search_osint` та `fetch_webpage_osint`.
  - **Крипто й моніторинг гаманців**: `trace_crypto_wallet`, `start_wallet_monitor`, `manage_wallet_monitor` (`stop`, `rescan`, `utxos`, `price`), винесення транзакцій на граф.
  - **Watchlists і алерти**: перегляд, створення, редагування, видалення правил спостереження та тріаж алертів.
- **Автономний цикл і збереження чату**:
  - До **16 ітерацій** із трансляцією прогресу через WebSocket, збереженням історії чату для кожної дошки (`GET/PUT/DELETE /api/v1/ai/investigations/:id/chat`), живим **AI-журналом** та клікабельними **`nextSteps`**.
- **Google Gemini + локальна Ollama + Hybrid RAG**:
  - Основний рушій — **Google Gemini** (`gemini-2.5-flash`, `google-genai` SDK) з авто-retry/fallback при 429/503 і таймаутом 60 с. Налаштування доступні в `/settings` (кнопка Google AI Studio + жива перевірка ключа) або через `.env`.
  - Локальна **Ollama** (`OLLAMA_URL`, захист від cloud-metadata SSRF) та **Hybrid Vector + BM25 RAG** із підтримкою кирилиці.

Див. також [services/ai-agent/AGENT.md](../../../services/ai-agent/AGENT.md).
