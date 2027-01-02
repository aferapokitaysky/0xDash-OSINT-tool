<p align="center">
  <img src="docs/assets/banner-0xdash.jpg" alt="0xDash — OSINT Workspace" width="100%" />
</p>

# 0xDash

**0xDash** — модульная платформа и бесконечная интерактивная доска для OSINT-расследований с **53 OSINT-провайдерами**, встроенным **Wappalyzer-движком распознавания стека с логотипами**, автономным **43-инструментным AI-агентом (Gemini / Ollama + Hybrid RAG)**, мульчейн-трассировкой и мониторингом криптокошельков (включая UTXO), Figma-подобным магнитным выравниванием карточек, 2D/3D графом связей, 2D/3D гео-картами, анализом EXIF/PDF/Office метаданных, Watchlists и экспортом в Markdown / PDF / STIX 2.1.

**[Русский](#русский) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

---

## Документация ([`docs/`](docs/README.md))

| Раздел | Описание |
|---|---|
| [Оглавление (RU / UK / EN)](docs/README.md) | Навигация по всем разделам документации на 3 языках |
| [Архитектура системы](docs/ru/architecture/overview.md) | Монорепозиторий, стек (Next.js + NestJS + FastAPI AI Agent), 7 Docker-контейнеров, потоки данных |
| [Безопасность и тестирование](docs/ru/architecture/security-and-testing.md) | JWT/2FA/RBAC, AES-256-GCM секреты, SSRF/ReDoS-защита, 195 юнит-тестов (Node + Python) и E2E |
| [Руководство по доске 0xDash](docs/ru/features/whiteboard.md) | Холст, магнитное выравнивание, Wappalyzer-стек с логотипами, «Чистый граф», сводки, кластеры, 2D/3D карты и 3D-граф |
| [Автономный AI-агент и AI-журнал](docs/ru/features/ai-agent.md) | Gemini / Ollama, 43 OSINT-инструмента, автономные расследования (до 16 шагов), Hybrid RAG, сохранение чата |
| [Крипто-аналитика, трекинг и Watchlists](docs/ru/features/crypto-and-watchlists.md) | Мульчейн-трассировка (1–3 хопа), `+1 хоп`, биржи/миксеры, мониторинг кошельков, UTXO и алерты |
| [Мониторинг кошельков и UTXO](docs/ru/features/wallet-monitoring.md) | Подробно про EVM/UTXO/TRX/SOL/TON историю, цены DeFiLlama и разбор транзакций на графе |
| [Каталог OSINT-провайдеров (53 шт.)](docs/ru/providers/catalog.md) | Все провайдеры по категориям (инфраструктура, веб/Wappalyzer, утечки, SOCMINT, крипто, корпоративный OSINT) + SDK |
| [Справочник REST API](docs/ru/api/reference.md) | Все контроллеры NestJS (`auth`, `investigations`, `entities`, `providers`, `ai`, `playbooks`, `wallet-monitors`, `watchlists`, `evidence`, `search`, `activity`, `health`) |
| [Правила AI-агента](services/ai-agent/AGENT.md) | Методология расследований, протоколы и правила безопасности агента |

---

<a id="русский"></a>
## Ключевые возможности

> [!IMPORTANT]
> **Принцип контроля аналитика:** все проверки запускаются **строго вручную по кнопке** (или по явному запросу в AI-агент) — никаких скрытых фоновых автозапусков при добавлении индикаторов.

- **Бесконечная OSINT-доска, магнитное выравнивание и «Чистый граф»**:
  - **Магнитные направляющие (Figma-style Smart Alignment)**: при перетаскивании карточек автоматически срабатывает привязка по центру (`CENTER X / CENTER Y`, бирюзовый пунктир), по краям (розовый пунктир) и по **равным интервалам** между соседними карточками с отображением расстояний в пикселях (`186` ↔ `186`). Удерживайте `Alt` для свободного движения без привязки; при выделении 2+ карточек доступно меню выравнивания и равномерного распределения (`Align & Distribute`).
  - **Wappalyzer-стек технологий с официальными логотипами**: провайдер `web-tech-trackers` распознаёт **100+ технологий** по HTTP-заголовкам, кукам, `<meta>`, скриптам, HTML и клиентским SPA JS-бандлам, группируя их по 10 категориям (`Языки`, `Фреймворки`, `CMS`, `UI / CSS`, `Серверы`, `CDN`, `Защита`, `Аналитика`, `Платежи`, `Библиотеки`) с официальными иконками и версиями на карточке `INFO · Стек`, в инспекторе и сводке.
  - **Единый сводный отчёт-хаб (Unified Report Hub)** и умная выжимка прямо на карточке сущности без загромождения холста.
  - **Кластеры с наследованием цвета**, **Живой AI-журнал** и личное пространство **«Мои заметки»** (с сохранением текста при скрытии).
  - **Полное досье сущности + PDF** (`/entities/[id]`) и **реестр сущностей (`/entities`)** с серверным поиском, фильтрами, удалением отдельных записей и очисткой неиспользуемых индикаторов.
- **53 OSINT-провайдера (44+ бесплатно без ключей)**:
  - **Инфраструктура и сеть**: DNS, WHOIS, RDAP, Shodan InternetDB, GeoIP/ASN, BGP/RIPEstat, BGPView/PeeringDB, TCP Port Scan (Nmap-лайт), VPN/Proxy/Tor/Hosting, 8× DNSBL, SSL/TLS, Reverse IP / OTX.
  - **Веб, Wappalyzer и пассивный рекон**: HTTP Security Headers, Wappalyzer Tech Stack + SPA Bundle Probe + Reverse Analytics трекеры (`GA`/`GTM`/`YM`/`AdSense`/`FB Pixel`), `crt.sh` (+ история), Passive Subdomains, Wayback Machine (+ diff и URLs), `robots.txt`/`security.txt`/OIDC, Favicon `mmh3` hash, Typosquatting (`dnstwist`), JS Endpoint & Cloud Bucket Miner.
  - **Угрозы и утечки**: Public Threat Intel (`urlscan.io` + `URLhaus`), MalwareBazaar & ThreatFox, NVD / CISA KEV, Hudson Rock (Infostealers), XposedOrNot, агрегатор баз утечек (`breach-databases-all`), опционально VirusTotal / AbuseIPDB / HIBP.
  - **SOCMINT, почта и люди**: 46-платформенный сканер никнеймов + упоминания в поиске, Telegram Public Channels, GitHub Commit Email Finder, Email Intel (MX/SPF/DMARC/Gravatar), PGP Keyserver, Phone Intel (E.164), публичный поиск по персонам, опционально Sherlock и Holehe.
  - **Крипто и корпоративный OSINT**: Multi-Chain Crypto Explorer (**ETH, BNB, POL, ARB, BASE, OP, AVAX, BTC, LTC, DASH, DOGE, BCH, TRX, SOL, TON**), анализ смарт-контрактов (`crypto-contract`), ENS/Web3, Etherscan, Dune (`crypto-labels`), Chainabuse (`crypto-aml`), GLEIF LEI, OpenSanctions, SEC EDGAR.
- **Автономный AI-агент (`services/ai-agent`, 43 инструмента)**:
  - **Google Gemini** (`gemini-2.5-flash` по умолчанию, живой выбор моделей и проверка ключа в `/settings` с прямым переходом в Google AI Studio, автоматический retry/fallback при 503/429) и локальная **Ollama**.
  - Автономный цикл расследования (до 16 шагов), персистентная история чата, живые статусы прогресса по WebSocket, Hybrid Vector + BM25 RAG (с поддержкой кириллицы), пиннинг карточек и кликабельные `nextSteps`.
- **Гео-аналитика, файловый OSINT, 3D-граф и экспорт**:
  - 2D/3D тёмные карты OpenFreeMap (без API-ключа) + Общая гео-карта расследования с маршрутами и расчётом расстояний (Haversine).
  - Drag-and-drop JPEG/PNG/PDF/DOCX/XLSX/PPTX → SHA-256/MD5, EXIF/GPS (авто-карта), Reverse Image Search Launchpad.
  - Интерактивный **3D-граф**, кратчайший путь (BFS), центральность хабов, Smart Cleanup, скрытые корреляции, снимки версий и экспорт в **Markdown**, **HTML/PDF**, **STIX 2.1**, **SVG**, **JSON**.

## Стек

| Слой | Технологии |
|---|---|
| Frontend (`apps/web`) | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, TanStack Query, MapLibre GL, Lucide |
| Backend (`apps/api`) | NestJS, TypeScript, Prisma ORM, BullMQ, Zod, Passport JWT, Swagger |
| AI Agent (`services/ai-agent`) | Python 3.12, FastAPI, Google Gemini (`google-genai`) / Ollama, Hybrid Vector + BM25 RAG |
| Общие пакеты (`packages/*`) | `@osint/types` (DTO и схемы), `@osint/plugin-sdk` (`BaseProvider`, лимиты, SSRF-guard) |
| Инфраструктура | PostgreSQL 16, Redis 7, OpenSearch 2, Nginx, Docker Compose (7 контейнеров) |

### Быстрый запуск через Docker

```bash
# 1. Создать .env из шаблона и настроить секреты/ключи
cp .env.example .env

# 2. Собрать и поднять весь стек (7 сервисов)
docker compose up -d --build
```

После запуска:
- **Веб-интерфейс 0xDash (Nginx)**: `http://localhost:8080` (или `http://localhost:${NGINX_PORT}`, например `http://localhost:8081`)
- **Next.js напрямую**: `http://127.0.0.1:3000`
- **NestJS API**: `http://127.0.0.1:4000/api/v1/health`
- **AI Agent (FastAPI)**: `http://127.0.0.1:8001/health`
- **Swagger документация**: `http://localhost:8080/docs` (в dev-режиме или при `ENABLE_SWAGGER=true`)

### Аккаунт по умолчанию (создаётся автоматически при первом старте)
- **Email**: `admin@osint.local`
- **Пароль**: `Admin123!osint`
*(Настраивается через `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` в `.env`; для продакшена установите `SEED_ADMIN_ENABLED=false`.)*

### Автотесты

```bash
# Все юнит-тесты API и Web (Node native test runner, 165 тестов)
node --experimental-strip-types --test $(find apps -name "*.test.mjs")

# Юнит-тесты Python AI-агента (30 тестов)
PYTHONPATH=services/ai-agent python -m unittest services/ai-agent/tests/test_rag_and_tools.py -v

# Сквозные E2E-тесты против работающего Docker-стека
node scripts/e2e-test.mjs
```
