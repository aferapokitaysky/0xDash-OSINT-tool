<p align="center">
  <img src="docs/assets/banner-0xdash.jpg" alt="0xDash — OSINT Workspace" width="100%">
</p>

# 0xDash

**[Русский](README.md) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

**0xDash** — модульна платформа з нескінченною інтерактивною дошкою для OSINT-розслідувань: **53 OSINT-провайдери**, вбудований **Wappalyzer-рушій визначення стеку з офіційними логотипами**, автономний **AI-агент на 43 інструменти (Google Gemini / Ollama + Hybrid RAG)**, мультичейн-трасування та моніторинг криптогаманців (включно з UTXO), магнітне вирівнювання карток у стилі Figma, 2D/3D карти й 3D-граф зв’язків, аналіз метаданих EXIF/PDF/Office, Watchlists та експорт у Markdown / PDF / STIX 2.1.

## Документація ([`docs/uk/`](docs/uk/README.md))

| Розділ | Опис |
|---|---|
| [Зміст документації (RU / UK / EN)](docs/README.md) | Навігація по всіх розділах на 3 мовах |
| [Архітектура системи](docs/uk/architecture/overview.md) | Монорепозиторій, стек (Next.js + NestJS + FastAPI AI Agent), Docker (7 сервісів) і потоки даних |
| [Безпека й тестування](docs/uk/architecture/security-and-testing.md) | JWT/2FA/RBAC, AES-256-GCM шифрування ключів, SSRF/ReDoS-захист, 195 модульних тестів та E2E |
| [Посібник із дошки](docs/uk/features/whiteboard.md) | Полотно, магнітне вирівнювання, Wappalyzer-стек із логотипами, «Чистий граф», кластери, 2D/3D карти та експорт |
| [Автономний AI-агент](docs/uk/features/ai-agent.md) | Gemini / Ollama, 43 інструменти, автономні розслідування (до 16 кроків), Hybrid RAG, збереження чату |
| [Крипто-аналітика та Watchlists](docs/uk/features/crypto-and-watchlists.md) | Мультичейн-трасування (1–3 хопи), `+1 хоп`, моніторинг гаманців, UTXO, ціни DeFiLlama та алерти |
| [Каталог OSINT-провайдерів (53)](docs/uk/providers/catalog.md) | Усі 53 провайдери за категоріями та SDK плагінів |
| [Довідник REST API](docs/uk/api/reference.md) | Маршрути API та права доступу RBAC |
| [Правила AI-агента](services/ai-agent/AGENT.md) | Методологія та правила безпеки агента |

### Основні можливості

- **Нескінченна OSINT-дошка, магнітне вирівнювання та «Чистий граф»** — магнітні напрямні у стилі Figma (`CENTER X / CENTER Y`, краї, рівні відступи `186` ↔ `186`, `Alt` для вільного перетягування) + меню групового вирівнювання й розподілу; Єдиний зведений хаб звітів; кластери з успадкуванням кольору гілки; живий AI-журнал + особисті нотатки; 3D-граф; реєстр сутностей (`/entities`) з очищенням невикористаних записів та повним PDF-досьє (`/entities/[id]`).
- **Wappalyzer-стек технологій із реальними логотипами** — `web-tech-trackers` розпізнає **100+ технологій** за заголовками, cookies, `<meta>`, скриптами, HTML та SPA JS-бандлами й виводить офіційні логотипи, версії та 10 категорій у картці `INFO · Стек`, інспекторі та зведенні.
- **53 OSINT-провайдери (44+ безкоштовно без ключів)** — DNS, WHOIS, RDAP, Shodan InternetDB, GeoIP/ASN, BGP/RIPEstat, BGPView/PeeringDB, TCP Port Scan, VPN/Proxy/Tor/Hosting, 8× DNSBL, SSL/TLS, Reverse IP/OTX, HTTP Security Headers, Wappalyzer Tech Stack + Reverse Analytics трекери, `crt.sh` (+ історія), Passive Subdomains, Wayback (+ diff і URLs), `robots.txt`/`security.txt`/OIDC, Favicon `mmh3`, Typosquatting (`dnstwist`), JS Endpoint & Cloud Bucket Miner, Threat Intel (`urlscan.io` + `URLhaus`), MalwareBazaar/ThreatFox, NVD/CISA KEV, Hudson Rock, XposedOrNot, 46-платформний Username OSINT, Telegram Public Channels, GitHub Commit Emails, Email Intel, PGP Keyserver, Phone Intel (E.164), Person Public Intel, Multi-Chain Crypto Explorer + Smart Contract + ENS, GLEIF LEI, OpenSanctions, SEC EDGAR, а також опційні ключові/CLI-провайдери в `/settings`.
- **Автономний AI-агент (`services/ai-agent`, 43 інструменти)** — **Google Gemini** (`gemini-2.5-flash` за замовчуванням, перевірка ключа та інтеграція Google AI Studio в `/settings`, авто-retry/fallback при 429/503) або локальна **Ollama**, Hybrid Vector + BM25 RAG, живий прогрес через WebSocket і збережена історія чату.
- **Геоаналітика, файловий OSINT та експорт** — темні карти OpenFreeMap `2D | 3D`, загальна карта розслідування з Haversine-калькулятором, drag-and-drop JPEG/PNG/PDF/DOCX/XLSX/PPTX, експорт у Markdown, HTML/PDF, STIX 2.1, SVG та JSON.

Перевірки запускаються виключно вручну аналітиком або за явним запитом до AI-агента.

## Стек

| Шар | Технології |
|---|---|
| Frontend (`apps/web`) | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, TanStack Query, MapLibre GL, Lucide |
| Backend (`apps/api`) | NestJS, TypeScript, Prisma ORM, BullMQ, Zod, Passport JWT, Swagger |
| AI Agent (`services/ai-agent`) | Python 3.12, FastAPI, Google Gemini (`google-genai`) / Ollama, Hybrid Vector + BM25 RAG |
| Спільні пакети (`packages/*`) | `@osint/types` (DTO і схеми), `@osint/plugin-sdk` (`BaseProvider`, ліміти, SSRF-захист) |
| Інфраструктура | PostgreSQL 16, Redis 7, OpenSearch 2, Nginx, Docker Compose (7 контейнерів) |

## Запуск через Docker

```bash
cp .env.example .env
# Укажіть JWT_ACCESS_SECRET і JWT_REFRESH_SECRET у .env.
docker compose up -d --build
```

- **Вебінтерфейс (Nginx)**: `http://localhost:8080` (або `${NGINX_PORT}`)
- **Next.js напряму**: `http://127.0.0.1:3000`
- **API health**: `http://127.0.0.1:4000/api/v1/health`
- **AI Agent health**: `http://127.0.0.1:8001/health`
- **Swagger документація**: `http://localhost:8080/docs` (у dev-режимі або з `ENABLE_SWAGGER=true`)

Типовий обліковий запис для першого запуску: `admin@osint.local` / `Admin123!osint` (налаштовується через `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`; для production встановіть `SEED_ADMIN_ENABLED=false`).

## Автотести

```bash
# Усі модульні тести API та Web (Node native test runner, 165 тестів)
node --experimental-strip-types --test $(find apps -name "*.test.mjs")

# Модульні тести Python AI-агента (30 тестів)
PYTHONPATH=services/ai-agent python -m unittest services/ai-agent/tests/test_rag_and_tools.py -v

# Наскрізні E2E-тести проти запущеного Docker-стека
node scripts/e2e-test.mjs
```
