<p align="center">
  <img src="docs/assets/banner-0xdash.jpg" alt="0xDash — OSINT Workspace" width="100%">
</p>

# 0xDash

**[Русский](README.md) · [🇺🇦 Українська](README.uk.md) · [🇬🇧 English](README.en.md)**

**0xDash** — модульна платформа з нескінченною інтерактивною дошкою для OSINT-розслідувань. Вона підтримує графи зв’язків, 2D/3D геокарти, аналіз метаданих EXIF, PDF та Office, пошук збігів між розслідуваннями й експорт у Markdown, PDF і STIX 2.1.

## Документація ([`docs/uk/`](docs/uk/README.md))

| Розділ | Опис |
|---|---|
| [Зміст документації (RU / UK / EN)](docs/README.md) | Навігація по всіх розділах на 3 мовах |
| [Архітектура системи](docs/uk/architecture/overview.md) | Структура репозиторію, технології, Docker (7 сервісів) і потоки даних |
| [Безпека й тестування](docs/uk/architecture/security-and-testing.md) | Захист і запуск автоматичних тестів |
| [Посібник із дошки](docs/uk/features/whiteboard.md) | Полотно, зв’язки, кластери, карти, Pivot і експорт |
| [Автономний AI-агент](docs/uk/features/ai-agent.md) | Gemini / Ollama, автономні розслідування (до 16 кроків), BM25 RAG |
| [Крипто-аналітика та Watchlists](docs/uk/features/crypto-and-watchlists.md) | Мультичейн-трасування (1–3 хопи), `+1 хоп`, моніторинг гаманців і алерти |
| [Каталог OSINT-провайдерів](docs/uk/providers/catalog.md) | Провайдери та підключення власних |
| [Довідник REST API](docs/uk/api/reference.md) | Маршрути API та права доступу |
| [Правила AI-агента](services/ai-agent/AGENT.uk.md) | Методологія та правила безпеки агента |

### Основні можливості

- **Нескінченна OSINT-дошка** — картки сутностей, нотатки, вільне малювання, виділення рамкою, групове переміщення, стрілки з чотирьох ручок зі створенням пов’язаних карток, скасування й повтор, мінікарта, палітра команд (`Ctrl+K`) і кнопка **«Упорядкувати»**.
- **21 безкоштовний OSINT-провайдер без ключів** — DNS, WHOIS, RDAP, Shodan InternetDB, GeoIP/ASN, відкриті порти (TCP/Nmap), VPN/Proxy/Tor/Hosting, DNSBL, SSL/TLS, BGP/ASN (RIPEstat), HTTP/Security Headers, знімки сайтів і технології та аналітичні трекери (`GA`/`GTM`/`Yandex Metrika`/`AdSense`/`FB Pixel`), `crt.sh`, Wayback Machine, `robots.txt`/`security.txt`/OIDC, Email Intel (MX/SPF/DMARC/Gravatar), пошук імен користувачів і публічних email у комітах GitHub, Crypto Blockchain Explorer (BTC/ETH/TRON/Solana та граф контрагентів), Phone Intel (E.164), Threat Intel (urlscan.io та URLhaus).
- **Геоаналітика й карти 2D/3D** — темні картки карт, перемикання `2D | 3D`, автоматичні карти для GeoIP і EXIF GPS, загальна карта розслідування з точками й маршрутами, калькулятор відстані Haversine та приблизного часу перельоту чи поїздки.
- **Файли й медіа** — перетягніть JPEG/PNG/PDF/DOCX/XLSX/PPTX на дошку, щоб отримати SHA-256/MD5, EXIF (камера, ПЗ, дати, GPS), метадані PDF/Office і посилання на зворотний пошук у Google Lens, Yandex Images, TinEye та Bing Visual.
- **Аналітика й експорт** — збіги між кейсами (`+N кейс`), Pivot Playbooks, найкоротший шлях (BFS), центральність вузлів, 3D-граф, знімки версій дошки, масове виділення IOC та експорт у Markdown (`.md`), HTML/PDF, STIX 2.1 (`.json`), SVG і JSON.
- **Організація та профіль** — папки й обране, перейменування та видалення дощок, налаштування профілю, активні сесії, 2FA/TOTP і seed-фраза відновлення.

Перевірки запускаються вручну. Додавання картки саме по собі не запускає перевірку. Платформа призначена для роботи з публічними джерелами, без закритих дампів і ботів для доступу до викрадених баз.

## Стек

| Шар | Технології |
|---|---|
| Frontend (`apps/web`) | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, TanStack Query, Lucide |
| Backend (`apps/api`) | NestJS, TypeScript, Prisma ORM, BullMQ, Zod, Passport JWT, Swagger |
| Спільні пакети (`packages/*`) | `@osint/types` (DTO і схеми), `@osint/plugin-sdk` (`BaseProvider`, ліміти, повтори) |
| Інфраструктура | PostgreSQL 16, Redis 7, OpenSearch 2, Nginx, Docker Compose |

## Запуск через Docker

Потрібен Docker Desktop або Docker Engine із Compose.

```bash
cp .env.example .env
# Укажіть JWT_ACCESS_SECRET і JWT_REFRESH_SECRET у .env.
# За потреби змініть POSTGRES_PORT, REDIS_PORT і NGINX_PORT.
docker compose up -d --build
```

Після запуску вебінтерфейс доступний на `http://localhost:8080` або за портом `NGINX_PORT`. Next.js напряму працює на `http://localhost:3000`, API — на `http://localhost:4000/api/v1/health`.

Swagger доступний на `http://localhost:8080/api/docs`.

Типовий обліковий запис для першого запуску

- Email — `admin@osint.local`
- Пароль — `Admin123!osint`

Початковий обліковий запис налаштовується через `SEED_ADMIN_EMAIL` та `SEED_ADMIN_PASSWORD`. Для production вимкніть його автоматичне створення за допомогою `SEED_ADMIN_ENABLED=false`.

## Тести

```bash
# Модульні тести геометрії, аналітики, метаданих та експорту
node --experimental-strip-types --test \
  apps/api/src/modules/evidence/file-metadata.util.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-geometry.test.mjs \
  apps/web/src/components/whiteboard/whiteboard-export.test.mjs
```

Для наскрізних HTTP-тестів потрібен окремий запущений стек:

```bash
# Наскрізні тести проти запущеного Docker-стека
node scripts/e2e-test.mjs
```

## Sherlock і Holehe

Для необов’язкових інтеграцій установіть відповідні програми й задайте абсолютні шляхи `SHERLOCK_EXECUTABLE` та `HOLEHE_EXECUTABLE` на сервері API. Без налаштування провайдери вимкнені. Однакове ім’я користувача не підтверджує, що профілі належать одній людині. Перевіряйте адреси лише за наявності дозволу.
