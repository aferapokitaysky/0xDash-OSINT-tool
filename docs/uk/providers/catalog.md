**[🇷🇺 Русский](../../ru/providers/catalog.md) · [🇺🇦 Українська](catalog.md) · [🇬🇧 English](../../en/providers/catalog.md)**

# Каталог OSINT-провайдерів 0xDash

У 0xDash зареєстровано **53 OSINT-провайдери**: **44+ працюють безкоштовно без API-ключів**, ще 7 підключаються ключами через `.env` або `/settings` (`ADMIN`) і 2 є опційними локальними CLI (`sherlock`, `holehe`).

## Основні безкоштовні провайдери (44+ із коробки)

| ID | Назва | Типи | Джерело / механізм | Результат |
|---|---|---|---|---|
| `dns` | DNS Records | `DOMAIN` | Node DNS (`A`, `AAAA`, `MX`, `NS`, `TXT`) | IP-адреси (пов’язані `IP`), поштові сервери, NS, TXT |
| `whois` | WHOIS Lookup | `DOMAIN`, `IP` | TCP/RDAP WHOIS | Реєстратор, власник, діапазони, контакти |
| `rdap-whois` | RDAP Deep WHOIS (JSON) | `DOMAIN`, `IP` | `rdap.org` | Дати реєстрації та завершення дії, статуси, NS, реєстратор (`COMPANY`), email (`EMAIL`) |
| `shodan` | Shodan InternetDB | `IP` | `internetdb.shodan.io` (безкоштовно) | Відкриті порти, хости, CPE, вразливості CVE, теги |
| `ip-geo` | GeoIP / ASN Location | `IP` | `ipwho.is` | Країна, місто, `latitude`/`longitude` (**автокарта 2D/3D**), ISP, ASN (`ASN`), організація (`COMPANY`) |
| `bgp-asn` | BGP / ASN & Prefix Recon | `IP` | `stat.ripe.net` (RIPEstat) | ASN, анонсований префікс, підмережі, власник (`COMPANY`), контакти для скарг (`EMAIL`) |
| `port-scan` | Відкриті порти (Nmap / TCP) | `IP`, `DOMAIN` | Пряме TCP-з’єднання (21 поширений порт, SSRF-захист) | Відкриті порти й сервіси (SSH, HTTP/S, RDP, SMB, MySQL, PG, Redis) та сигнали ризику |
| `vpn-proxy-tor` | VPN, проксі, Tor, хостинг | `IP` | `ip-api.com` + `dnsel.torproject.org` | Ознаки `is_tor_exit`, `is_vpn_or_proxy`, `is_hosting`, `is_mobile`, PTR, ISP |
| `dnsbl-blacklist` | DNSBL / RBL списки блокування | `IP` | 8 публічних DNSBL-зон | Перевірка IP у Spamhaus ZEN, Barracuda, SpamCop, SORBS, UCEPROTECT, CBL, PSBL, NixSpam |
| `ssl-cert` | SSL/TLS Certificate Inspector | `DOMAIN`, `IP`, `URL` | Пряме TLS-з’єднання (SSRF-захист) | SAN-домени (пов’язані `DOMAIN`), видавець, строк дії, SHA-256, ознаки самопідписаного або простроченого сертифіката |
| `http-headers` | HTTP & Security Headers | `DOMAIN`, `URL` | Прямий HTTP GET (SSRF-захист, ручні перенаправлення) | HTTP-статус, `Title`, `Server`, `X-Powered-By`, наявність `HSTS`/`CSP`/`XFO`/`XCTO` |
| `web-tech-trackers` | Wappalyzer-стек, знімок і трекери | `DOMAIN`, `URL` | **Wappalyzer-сумісний рушій (100+ сигнатур)** + SPA JS-бандл (SSRF-захист) + Microlink | **Згрупований стек з офіційними логотипами й версіями** (`INFO · Стек`, інспектор, зведення), **ідентифікатори аналітики** (`UA-`, `G-`, `GTM-`, `YM-`, `ca-pub-`, `FB-`), знімок сайту |
| `crtsh` | Certificate Transparency | `DOMAIN` | `crt.sh` JSON API | Історичні піддомени з журналів CT (пов’язані `DOMAIN`) |
| `wayback` | Wayback Machine | `DOMAIN`, `URL` | `web.archive.org` CDX API | Перша й остання дати архівації, кількість знімків, приклади URL |
| `well-known-recon` | robots.txt / security.txt / OIDC | `DOMAIN`, `URL` | Пасивний HTTP GET (SSRF-захист) | Заборонені шляхи `robots.txt`, URL із `sitemap.xml`, контакти `security.txt` (`EMAIL`), емітент OIDC |
| `threat-intel` | Public Threat Intel | `DOMAIN`, `IP`, `URL`, `HASH` | `urlscan.io` + `abuse.ch` URLhaus | Збіги з даними про шкідливі програми й фішинг, **знімок urlscan**, сервер, ASN |
| `email-intel` | Email Infrastructure & Pivot | `EMAIL` | DNS MX/TXT, Gravatar і GitHub | MX, SPF, DMARC, disposable email, Gravatar (ім’я, місце, соцмережі), **перехід від email до імені користувача** |
| `username-osint` | Сканер імен користувачів (25+ платформ) | `USERNAME` | 25 публічних API та перевірених профілів | Публічні API та профілі GitHub, GitLab, Telegram, Reddit, Bluesky, Keybase, HackerNews, DockerHub, npm, PyPI, Codeberg, Bitbucket, Codeforces, Chess.com, Lichess, Steam, Habr, Mastodon, TryHackMe, HackerOne, Medium, Linktree, Gravatar, VK, Dev.to |
| `github-email-leak` | GitHub Commit Email Finder | `USERNAME` | `api.github.com` (профіль і публічні PushEvents) | Репозиторії, імена авторів і **публічні email із комітів** (пов’язані `EMAIL`) |
| `crypto-blockchain` | Crypto Explorer (BTC/ETH/TRON/SOL) | `CRYPTO_WALLET` | Blockstream, Ethplorer, TronScan, Solana RPC | Баланс, кількість транзакцій, токени, **граф контрагентів** (пов’язані `CRYPTO_WALLET`) |
| `phone-intel` | Phone Number OSINT | `PHONE` | Офлайн-парсер ITU E.164 | Нормалізація E.164, країна/регіон, посилання Telegram / WhatsApp / Viber |
| `favicon-hash` | Favicon Hash (`mmh3` / Shodan) | `DOMAIN`, `URL` | Прямий fetch і MurmurHash3 (SSRF-захист) | `http.favicon.hash:<mmh3>`, SHA-256 (`HASH`) і пошук копій та фішингових сайтів |
| `typosquat-dnstwist` | Тайпсквотинг і копії (dnstwist) | `DOMAIN` | Перестановки DNS і заміна TLD | Активні фішингові копії домену (пов’язані `DOMAIN`) |
| `reverse-ip-otx` | Reverse IP & AlienVault OTX | `IP`, `DOMAIN` | HackerTarget + OTX API | Сусідні сайти на IP (пов’язані `DOMAIN`), пасивний DNS, threat pulses |
| `js-endpoint-miner` | JS Bundle & API / Cloud Miner | `DOMAIN`, `URL` | Пасивний аналіз HTML і JS (SSRF-захист) | Маршрути `/api/`, S3/GCS/Azure buckets (`URL`), посилання Telegram, email (`EMAIL`) |
| `malwarebazaar-threatfox` | MalwareBazaar & ThreatFox | `HASH`, `IP`, `DOMAIN`, `URL` | `abuse.ch` public APIs | Підтверджені зразки шкідливих програм, C2-сервери, теги, сімейства загроз |
| `telegram-public` | Telegram Public Channel Parser | `USERNAME` | `t.me/s/<handle>` | Назва, опис, кількість підписників, аватар, згадки, посилання й криптогаманці з дописів |
| `gleif-company` | Реєстр юросіб GLEIF LEI | `COMPANY` | `api.gleif.org` v1 | LEI, юрисдикція, юридична адреса, статус, реєстраційний номер |
| `pgp-keyserver` | PGP Keyserver Lookup | `EMAIL`, `USERNAME` | Сервер ключів Ubuntu HKP | Відбитки PGP-ключів і пов’язані UID email ( `EMAIL`) |
| `ens-resolver` | ENS / Web3 Name Resolver | `DOMAIN`, `CRYPTO_WALLET` | `api.ensideas.com` | Перетворення `*.eth` ↔ `0x...` і аватар Web3-профілю |
| `crypto-contract` | Перевірка смарт-контрактів EVM | `CRYPTO_WALLET` | Публічний EVM RPC | Розрізняє EOA-гаманці та смарт-контракти |
| `bgpview-peeringdb` / `nvd-cisa-kev` / `opensanctions-corp` / `sec-edgar` | ASN, CVE KEV, Санкції, SEC | `ASN`, `IP`, `COMPANY`, `PERSON` | BGPView, CISA KEV, OpenSanctions, SEC EDGAR | Піринг, критичні CVE, санкційні/PEP-списки та корпоративні звіти |
| `passive-subdomains` / `crtsh-history` / `wayback-urls` / `wayback-diff` | Пасивний рекон та архів | `DOMAIN`, `URL` | Пасивний DNS, CT-логи, Wayback CDX | Історичні піддомени, URL та diff змін сторінок |
| `xposedornot-breach` / `hudsonrock-stealer` / `breach-databases-all` / `person-public-intel` | Витоки та пошук персон | `EMAIL`, `DOMAIN`, `USERNAME`, `PERSON` | Публічні API витоків та профілів | Перевірка компрометації, інфостілери, публічні профілі |

## Додаткові провайдери (API-ключі / CLI)

| ID | Змінна `.env` | Типи | Призначення |
|---|---|---|---|
| `hibp` | `HIBP_API_KEY` | `EMAIL` | Have I Been Pwned |
| `virustotal` | `VIRUSTOTAL_API_KEY` | `DOMAIN`, `IP`, `URL`, `HASH` | Репутація й результати перевірок VirusTotal |
| `abuseipdb` | `ABUSEIPDB_API_KEY` | `IP` | Оцінка зловживань AbuseIPDB |
| `etherscan` | `ETHERSCAN_API_KEY` | `CRYPTO_WALLET` | Розширена історія транзакцій Ethereum / BSC |
| `crypto-labels` | `DUNE_API_KEY` | `CRYPTO_WALLET` | Атрибуція та мітки адрес через Dune Analytics |
| `crypto-aml` | `CHAINABUSE_API_KEY` | `CRYPTO_WALLET` | Скарги на шахрайство й фішинг у Chainabuse |
| `sherlock` / `holehe` | `SHERLOCK_EXECUTABLE` / `HOLEHE_EXECUTABLE` | `USERNAME` / `EMAIL` | Опційні локальні CLI-інтеграції |

## Як додати провайдера

1.  Створіть `apps/api/src/modules/providers/integrations/<name>.provider.ts` і успадкуйте `BaseProvider` з `@osint/plugin-sdk`.
2.  Опишіть `readonly meta: ProviderMetadata` з полями `name`, `displayName`, `supports`, `requiresApiKey`.
3.  Реалізуйте `protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>>`. Поверніть `data` і за потреби `relatedEntities` та `riskSignals`.
4.  Зареєструйте екземпляр у `apps/api/src/modules/providers/provider.registry.ts`. Провайдер з’явиться в API, на сторінці провайдерів і в контекстному меню дошки.
