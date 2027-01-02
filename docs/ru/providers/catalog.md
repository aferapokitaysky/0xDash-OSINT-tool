**[🇷🇺 Русский](catalog.md) · [🇺🇦 Українська](../../uk/providers/catalog.md) · [🇬🇧 English](../../en/providers/catalog.md)**

# Каталог OSINT-провайдеров 0xDash (53 модуля)

В **0xDash** реализовано **53 OSINT-провайдера** (`apps/api/src/modules/providers/integrations/`). **44+ провайдера** работают **бесплатно из коробки без API-ключей**, а дополнительные коммерческие/CLI-провайдеры подключаются через `.env` или страницу **`/settings`** (для роли `ADMIN`).

---

## 1. Инфраструктура, сеть и DNS

| ID провайдера | Назначение и источники |
|---|---|
| `dns` | DNS-записи (`A`, `AAAA`, `MX`, `NS`, `TXT`) с авто-связыванием `IP` |
| `whois` | Классический WHOIS для доменов и IP |
| `rdap-whois` | Современный JSON RDAP (`rdap.org`): даты регистрации, статусы, NS, регистратор, контакты |
| `ip-geo` | GeoIP / ASN локация (`ipwho.is`) — координаты автоматически строят 2D/3D карту |
| `bgp-asn` | BGP / ASN & Prefix Recon через RIPEstat (`stat.ripe.net`): префиксы, владелец, abuse-контакты |
| `bgpview-peeringdb` | Расширенный анализ ASN, пиринга и точек обмена трафиком (BGPView / PeeringDB) |
| `shodan` | Shodan InternetDB (бесплатно): открытые порты, хостнеймы, CPE, CVE и теги |
| `port-scan` | TCP Port Scan (Nmap-лайт, 21 популярный порт с SSRF-guard) + риск-сигналы |
| `vpn-proxy-tor` | Детект Tor Exit Nodes (`dnsel.torproject.org`), VPN, Proxy и хостинг-провайдеров |
| `dnsbl-blacklist` | Проверка IP по 8 публичным DNSBL/RBL блеклистам (Spamhaus ZEN, Barracuda, SpamCop, SORBS и др.) |
| `ssl-cert` | Прямой TLS handshake: SAN-домены, издатель, срок действия, SHA-256 отпечаток |
| `reverse-ip-otx` | Соседние домены на одном IP (Reverse IP) + Passive DNS и пульсы AlienVault OTX |

---

## 2. Веб, технологии и пассивный рекон

| ID провайдера | Назначение и источники |
|---|---|
| `http-headers` | HTTP-статус, `Title`, `Server`, `X-Powered-By`, аудит заголовков безопасности (`HSTS`, `CSP`, `XFO`, `XCTO`) |
| `web-tech-trackers` | **Wappalyzer-совместимый Tech Stack Fingerprinting** (100+ сигнатур, версии, 10 категорий, проба клиентского SPA JS-бандла, официальные логотипы в UI) + скриншот сайта + **Reverse Analytics трекеры** (`UA-`, `G-`, `GTM-`, `YM-`, `ca-pub-`, `FB-`) |
| `crtsh` | Поиск поддоменов в логах Certificate Transparency (`crt.sh`) |
| `crtsh-history` | Исторический анализ выпущенных сертификатов и эволюции поддоменов |
| `passive-subdomains` | Агрегированный пассивный поиск поддоменов из публичных источников |
| `wayback` | Сводка архивных снимков Wayback Machine (`web.archive.org`) |
| `wayback-urls` | Извлечение исторических URL и эндпоинтов из архивов Wayback |
| `wayback-diff` | Сравнение изменений страниц во времени по снимкам Wayback |
| `well-known-recon` | Пассивный сбор `robots.txt`, `sitemap.xml`, `/.well-known/security.txt` и `openid-configuration` |
| `favicon-hash` | Вычисление `mmh3` (Shodan favicon hash) и SHA-256 для поиска фишинговых клонов |
| `typosquat-dnstwist` | Генерация и DNS-проверка тайпосквоттинг-двойников домена |
| `js-endpoint-miner` | Пассивный майнинг JS-бандлов: скрытые `/api/` маршруты, S3/GCS/Azure бакеты, Telegram и email |

---

## 3. Угрозы, уязвимости и утечки

| ID провайдера | Назначение и источники |
|---|---|
| `threat-intel` | Public Threat Intel (`urlscan.io` + `abuse.ch` URLhaus) + скриншоты urlscan |
| `malwarebazaar-threatfox` | Проверка хешей, IP, доменов и URL по базам малвари и C2 (`abuse.ch`) |
| `nvd-cisa-kev` | Сопоставление найденных CVE с каталогом активно эксплуатируемых уязвимостей CISA KEV / NVD |
| `breach-databases-all` | 1-click агрегатор бесплатных проверок утечек (XposedOrNot, LeakCheck, Hudson Rock, COMB, EmailRep, Psbdmp) |
| `xposedornot-breach` | Проверка email по публичной базе инцидентов XposedOrNot |
| `hudsonrock-stealer` | Проверка компрометации инфостилерами через публичный API Hudson Rock Cavalier |

---

## 4. SOCMINT, почта, телефоны и люди

| ID провайдера | Назначение и источники |
|---|---|
| `username-osint` | **46-платформенный SOCMINT-сканер** (GitHub, GitLab, Telegram, TikTok, Instagram, X/Twitter, Reddit, VK, Steam, Habr, Bluesky и др.) + упоминания в поиске и 1-click Google Dorks |
| `telegram-public` | Парсер публичных Telegram-каналов и профилей (`t.me/s/<handle>`): аватар, подписчики, `@упоминания`, ссылки, криптокошельки |
| `github-email-leak` | Извлечение публичных репозиториев и email-адресов авторов из открытых коммитов GitHub |
| `email-intel` | MX, SPF, DMARC, disposable-детектор, Gravatar и Email → Username pivot |
| `pgp-keyserver` | Поиск открытых PGP-ключей и связанных UID-почт на HKP-серверах |
| `phone-intel` | Офлайн ITU E.164 нормализация, страна/регион и быстрые ссылки Telegram / WhatsApp / Viber |
| `person-public-intel` | Публичный OSINT-поиск упоминаний и связей по персонам |

---

## 5. Крипто, блокчейн и корпоративный OSINT

| ID провайдера | Назначение и источники |
|---|---|
| `crypto-blockchain` | Мульчейн-анализ кошельков (**ETH, BNB, POL, ARB, BASE, OP, AVAX, BTC, LTC, DASH, DOGE, BCH, TRX, SOL, TON**): баланс USD, число транзакций, токены, контрагенты |
| `crypto-contract` | Проверка EVM-адресов на наличие байткода смарт-контракта через публичный RPC |
| `ens-resolver` | Двусторонний резолв Web3-имён (`*.eth` ↔ `0x...`) и аватаров |
| `gleif-company` | Международный реестр юридических лиц GLEIF LEI: юрисдикция, адрес, статус |
| `opensanctions-corp` | Проверка компаний и персон по открытым санкционным и PEP-спискам OpenSanctions |
| `sec-edgar` | Поиск публичных отчётов и корпоративных регистраций в базе SEC EDGAR |

---

## 6. Дополнительные провайдеры (API-ключи / локальные CLI)

Ключи можно задать в `.env` **или прямо в веб-интерфейсе на странице `/settings`** (сохраняются в БД и применяются без перезапуска):

| ID провайдера | Переменная `.env` | Поддерживаемые типы | Назначение |
|---|---|---|---|
| `hibp` | `HIBP_API_KEY` | `EMAIL` | Have I Been Pwned |
| `virustotal` | `VIRUSTOTAL_API_KEY` | `DOMAIN`, `IP`, `URL`, `HASH` | Репутация и детекты VirusTotal |
| `abuseipdb` | `ABUSEIPDB_API_KEY` | `IP` | Оценка злоупотреблений AbuseIPDB |
| `etherscan` | `ETHERSCAN_API_KEY` | `CRYPTO_WALLET` | Расширенная история транзакций Ethereum / BSC |
| `crypto-labels` | `DUNE_API_KEY` | `CRYPTO_WALLET` | Атрибуция и метки адресов через Dune Analytics |
| `crypto-aml` | `CHAINABUSE_API_KEY` | `CRYPTO_WALLET` | Проверка жалоб на мошенничество и фишинг в Chainabuse |
| `sherlock` | `SHERLOCK_EXECUTABLE` | `USERNAME` | Опциональный локальный CLI `sherlock-project` |
| `holehe` | `HOLEHE_EXECUTABLE` | `EMAIL` | Опциональный локальный CLI `holehe` |

---

## Как добавить свой провайдер

1. Создайте файл `apps/api/src/modules/providers/integrations/<name>.provider.ts`, унаследовавшись от `BaseProvider` из `@osint/plugin-sdk`.
2. Опишите `readonly meta: ProviderMetadata` (`name`, `displayName`, `supports`, `requiresApiKey`).
3. Реализуйте `protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>>` (возвращайте `data`, `relatedEntities` и `riskSignals`).
4. Зарегистрируйте экземпляр в `apps/api/src/modules/providers/provider.registry.ts` — провайдер автоматически появится в API, `/settings`, ПКМ-меню доски и единой сводке отчётов.
