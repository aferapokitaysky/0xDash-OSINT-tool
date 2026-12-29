<p align="center">
  <img src="docs/assets/banner-0xdash.jpg" alt="0xDash — OSINT Workspace" width="100%" />
</p>

# 0xDash

**0xDash** — модульная платформа и бесконечная интерактивная доска для OSINT-расследований с **48 OSINT-провайдерами**, автономным **AI-агентом (Gemini / Ollama + RAG)**, мульчейн-трассировкой и мониторингом криптокошельков, 2D/3D графом связей, 2D/3D гео-картами, анализом EXIF/PDF/Office метаданных, Watchlists и экспортом в Markdown / PDF / STIX 2.1.

**[Русский](#русский) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

---

## Документация ([`docs/`](docs/README.md))

| Раздел | Описание |
|---|---|
| [Оглавление (RU / UK / EN)](docs/README.md) | Навигация по всем разделам документации на 3 языках |
| [Архитектура системы](docs/ru/architecture/overview.md) | Монорепозиторий, стек (Next.js + NestJS + FastAPI AI Agent), 7 Docker-контейнеров, потоки данных |
| [Безопасность и тестирование](docs/ru/architecture/security-and-testing.md) | JWT/2FA/RBAC, SSRF-защита (включая IPv6), защита от zip-бомб, юнит- и E2E-тесты |
| [Руководство по доске 0xDash](docs/ru/features/whiteboard.md) | Холст, режим «Чистый граф», единые сводки отчётов, наследование цвета кластеров, инспектор, 2D/3D карты и 3D-граф |
| [Автономный AI-агент и AI-журнал](docs/ru/features/ai-agent.md) | Gemini / Ollama, автономные расследования (до 16 шагов), BM25 RAG, пиннинг контекста, живой AI-журнал |
| [Крипто-аналитика, трекинг и Watchlists](docs/ru/features/crypto-and-watchlists.md) | Мульчейн-трассировка переводов (1–3 хопа), `+1 хоп`, биржи/миксеры, мониторинг кошельков и алерты |
| [Каталог OSINT-провайдеров (48 шт.)](docs/ru/providers/catalog.md) | Все провайдеры по категориям (инфраструктура, веб, утечки, SOCMINT, крипто, корпоративный OSINT) + SDK плагинов |
| [Справочник REST API](docs/ru/api/reference.md) | Все 12 контроллеров NestJS (`auth`, `investigations`, `entities`, `providers`, `ai`, `playbooks`, `wallet-monitors`, `watchlists`, `evidence`, `search`, `activity`, `health`) |
| [Правила AI-агента](services/ai-agent/AGENT.ru.md) | Методология расследований и правила безопасности агента |

---

<a id="русский"></a>
## Ключевые возможности

> [!IMPORTANT]
> **Принцип контроля аналитика:** все проверки запускаются **строго вручную по кнопке** (или по явному запросу в AI-агент) — никаких скрытых фоновых автозапусков при добавлении индикаторов.

- **Бесконечная OSINT-доска и режим «Чистый граф»**:
  - **Умный парсер выжимки прямо на карточке сущности**: баланс, транзакции, сети, гео, открытые порты, RBL/Tor/VPN, утечки и профили видны сразу на карточке без загромождения холста.
  - **Единый сводный отчёт-хаб (Unified Report Hub)**: вместо 5–6 громоздких коробок на одну сущность — одна компактная карточка с вкладками `★ Главное` + вкладки каждого провайдера, сворачиванием в 1 строку и удалением как отдельных отчётов, так и всего пакета разом.
  - **Кластеры с наследованием цвета**: цвет кластера окрашивает рамку, все карточки внутри и автоматически распространяется на всю дочернюю ветку (сущности, сводки, карты, заметки и стрелки).
  - **Живой AI-журнал + «Мои заметки»**: отдельное личное пространство аналитика (изумрудное, со скрытием и сохранением текста) и свободно перетаскиваемый живой AI-журнал, куда Gemini дописывает новые итерации анализа.
  - **Правый инспектор сущности**: строгий монохромный интерфейс с мгновенными подсказками на кнопках, блоком «Главное по объекту», быстрыми внешними эксплорерами и широкой визуальной лентой соцсетей и упоминаний.
- **48 OSINT-провайдеров**:
  - **Инфраструктура и сеть**: DNS, WHOIS, RDAP, Shodan InternetDB, GeoIP/ASN, BGP/RIPEstat, BGPView/PeeringDB, TCP Port Scan (Nmap-лайт), VPN/Proxy/Tor/Hosting, 8× DNSBL, SSL/TLS, Reverse IP / OTX.
  - **Веб и пассивный рекон**: HTTP Security Headers, скриншот сайта + Tech Stack + Reverse Analytics трекеры (`GA`/`GTM`/`YM`/`AdSense`/`FB Pixel`), `crt.sh` (+ история), Passive Subdomains, Wayback Machine (+ diff и URLs), `robots.txt`/`security.txt`/OIDC, Favicon `mmh3` hash, Typosquatting (`dnstwist`), JS Endpoint & Cloud Bucket Miner.
  - **Угрозы и утечки**: Public Threat Intel (`urlscan.io` + `URLhaus`), MalwareBazaar & ThreatFox, NVD / CISA KEV, Hudson Rock (Infostealers), XposedOrNot, агрегатор баз утечек (`breach-databases-all`), опционально VirusTotal / AbuseIPDB / HIBP.
  - **SOCMINT, почта и люди**: 46-платформенный сканер никнеймов + упоминания в поиске, Telegram Public Channels, GitHub Commit Email Finder, Email Intel (MX/SPF/DMARC/Gravatar), PGP Keyserver, Phone Intel (E.164), публичный поиск по персонам, опционально Sherlock и Holehe.
  - **Крипто и корпоративный OSINT**: Multi-Chain Crypto Explorer (**ETH, BSC, Polygon, Arbitrum, Base, Optimism, Avalanche, BTC, TRON, Solana, TON**), ENS/Web3 резолвер, Etherscan, GLEIF LEI, OpenSanctions, SEC EDGAR.
- **Автономный AI-агент (`services/ai-agent`)**:
  - Поддержка **Google Gemini** (с автоматическим retry при 503/429) и локальной **Ollama**.
  - Автономный цикл расследования (до 16 шагов), работа с инструментами доски, BM25 RAG по базе знаний (включая кириллицу), закрепление конкретных карточек в контекст чата и кликабельные `nextSteps`.
- **Крипто-трассировка, трекинг кошельков и Watchlists**:
  - Построение графа переводов на 1–3 хопа (входящие/исходящие/все, фильтр по минимальной сумме, авто-стоп на биржах и миксерах) + кнопка быстрого ветвления **`+1 хоп`**.
  - Постановка кошельков на мониторинг (`wallet-monitors`) и настраиваемые **Watchlists** с лентой алертов.
- **Гео-аналитика, файловый OSINT, 3D-граф и экспорт**:
  - 2D/3D тёмные карты OpenFreeMap (без API-ключа) + **Общая гео-карта расследования** с маршрутами и расчётом расстояний (Haversine).
  - Drag-and-drop JPEG/PNG/PDF/DOCX/XLSX/PPTX → SHA-256/MD5, EXIF/GPS (авто-карта), Reverse Image Search Launchpad.
  - Интерактивный **3D-граф**, кратчайший путь (BFS), центральность хабов, Smart Cleanup, скрытые корреляции, снимки версий и экспорт в **Markdown**, **HTML/PDF**, **STIX 2.1**, **SVG**, **JSON**.

## Стек

| Слой | Технологии |
|---|---|
| Frontend (`apps/web`) | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, TanStack Query, MapLibre GL, Lucide |
| Backend (`apps/api`) | NestJS, TypeScript, Prisma ORM, BullMQ, Zod, Passport JWT, Swagger |
| AI Agent (`services/ai-agent`) | Python 3.12, FastAPI, Google Gemini / Ollama, BM25 RAG |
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
- **Swagger документация**: `http://localhost:8080/api/docs`

### Аккаунт по умолчанию (создаётся автоматически при первом старте)
- **Email**: `admin@osint.local`
- **Пароль**: `Admin123!osint`
*(Настраивается через `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` в `.env`; для продакшена установите `SEED_ADMIN_ENABLED=false`.)*

### Автотесты

```bash
# Юнит-тесты
node --experimental-strip-types --test \
  apps/api/src/modules/evidence/file-metadata.util.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-geometry.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-export.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-3d-physics.test.mjs

# Сквозные E2E-тесты против работающего Docker-стека
node scripts/e2e-test.mjs
```
