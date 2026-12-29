**[🇷🇺 Русский](../../ru/providers/catalog.md) · [🇺🇦 Українська](../../uk/providers/catalog.md) · [🇬🇧 English](catalog.md)**

# 0xDash OSINT provider catalog

0xDash lists 33 providers. The catalog describes 30 without API keys and 3 enabled by keys in `.env`.

## Providers without API keys (30)

| ID | Name | Types | Source / mechanism | Output |
|---|---|---|---|---|
| `dns` | DNS Records | `DOMAIN` | Node DNS (`A`, `AAAA`, `MX`, `NS`, `TXT`) | IP addresses (related `IP` entities), mail servers, NS, TXT |
| `whois` | WHOIS Lookup | `DOMAIN`, `IP` | TCP/RDAP WHOIS | Registrar, owner, ranges and contacts |
| `rdap-whois` | RDAP Deep WHOIS (JSON) | `DOMAIN`, `IP` | `rdap.org` | Registration and expiration dates, status, NS, registrar (`COMPANY`), email (`EMAIL`) |
| `shodan` | Shodan InternetDB | `IP` | `internetdb.shodan.io` (free) | Open ports, hostnames, CPE, CVEs and tags |
| `ip-geo` | GeoIP / ASN Location | `IP` | `ipwho.is` | Country, city, `latitude`/`longitude` (**automatic 2D/3D map**), ISP, ASN (`ASN`), organization (`COMPANY`) |
| `bgp-asn` | BGP / ASN & Prefix Recon | `IP` | `stat.ripe.net` (RIPEstat) | ASN, announced prefix, subnets, owner (`COMPANY`), abuse contacts (`EMAIL`) |
| `port-scan` | Open ports (Nmap / TCP) | `IP`, `DOMAIN` | Direct TCP connect (21 common ports, SSRF guard) | Open ports and services (SSH, HTTP/S, RDP, SMB, MySQL, PG, Redis) and risk signals |
| `vpn-proxy-tor` | VPN, proxy, Tor, hosting | `IP` | `ip-api.com` + `dnsel.torproject.org` | `is_tor_exit`, `is_vpn_or_proxy`, `is_hosting`, `is_mobile`, PTR, ISP |
| `dnsbl-blacklist` | DNSBL / RBL blocklists | `IP` | 8 public DNSBL zones | IP checks against Spamhaus ZEN, Barracuda, SpamCop, SORBS, UCEPROTECT, CBL, PSBL and NixSpam |
| `ssl-cert` | SSL/TLS Certificate Inspector | `DOMAIN`, `IP`, `URL` | Direct TLS handshake (SSRF guard) | SAN domains (related `DOMAIN`), issuer, validity, SHA-256 fingerprint, self-signed or expired status |
| `http-headers` | HTTP & Security Headers | `DOMAIN`, `URL` | Direct HTTP GET (SSRF guard, manual redirects) | HTTP status, `Title`, `Server`, `X-Powered-By`, presence of `HSTS`/`CSP`/`XFO`/`XCTO` |
| `web-tech-trackers` | Screenshot, tech stack and trackers | `DOMAIN`, `URL` | HTML analysis (SSRF guard) and Microlink screenshot | **Site screenshot**, technology stack (Cloudflare, Nginx, Next.js, WP, etc.), **analytics IDs** (`UA-`, `G-`, `GTM-`, `YM-`, `ca-pub-`, `FB-` as related nodes) |
| `crtsh` | Certificate Transparency | `DOMAIN` | `crt.sh` JSON API | Historical subdomains from CT logs (related `DOMAIN`) |
| `wayback` | Wayback Machine | `DOMAIN`, `URL` | `web.archive.org` CDX API | First and last archive dates, snapshot count and sample URLs |
| `well-known-recon` | robots.txt / security.txt / OIDC | `DOMAIN`, `URL` | Passive HTTP GET (SSRF guard) | Disallowed `robots.txt` paths, URLs from `sitemap.xml`, `security.txt` contacts (`EMAIL`), OIDC issuer |
| `threat-intel` | Public Threat Intel | `DOMAIN`, `IP`, `URL`, `HASH` | `urlscan.io` + `abuse.ch` URLhaus | Malware and phishing matches, **urlscan screenshot**, server and ASN |
| `email-intel` | Email Infrastructure & Pivot | `EMAIL` | DNS MX/TXT, Gravatar and GitHub | MX, SPF, DMARC, disposable email, Gravatar (name, location, social links), **email-to-username pivot** |
| `username-osint` | Username SOCMINT Scanner (25+ platforms) | `USERNAME` | 25 public APIs and verified profiles | Public APIs and profiles on GitHub, GitLab, Telegram, Reddit, Bluesky, Keybase, HackerNews, DockerHub, npm, PyPI, Codeberg, Bitbucket, Codeforces, Chess.com, Lichess, Steam, Habr, Mastodon, TryHackMe, HackerOne, Medium, Linktree, Gravatar, VK and Dev.to |
| `github-email-leak` | GitHub Commit Email Finder | `USERNAME` | `api.github.com` (profile and public PushEvents) | Repositories, author names and **public commit emails** (related `EMAIL`) |
| `crypto-blockchain` | Crypto Explorer (BTC/ETH/TRON/SOL) | `CRYPTO_WALLET` | Blockstream, Ethplorer, TronScan, Solana RPC | Balance, transaction count, tokens and **counterparty graph** (related `CRYPTO_WALLET`) |
| `phone-intel` | Phone Number OSINT | `PHONE` | Offline ITU E.164 parser | E.164 normalization, country or region, Telegram / WhatsApp / Viber links |
| `favicon-hash` | Favicon Hash (`mmh3` / Shodan) | `DOMAIN`, `URL` | Direct fetch and MurmurHash3 (SSRF guard) | `http.favicon.hash:<mmh3>`, SHA-256 (`HASH`), and searches for copies and phishing sites |
| `typosquat-dnstwist` | Typosquatting / lookalikes (dnstwist) | `DOMAIN` | DNS permutations and TLD swaps | Active lookalike domains (related `DOMAIN`) |
| `reverse-ip-otx` | Reverse IP & AlienVault OTX | `IP`, `DOMAIN` | HackerTarget + OTX API | Neighboring sites on the same IP (related `DOMAIN`), passive DNS and threat pulses |
| `js-endpoint-miner` | JS Bundle & API / Cloud Miner | `DOMAIN`, `URL` | Passive HTML and JS parsing (SSRF guard) | `/api/` routes, S3/GCS/Azure buckets (`URL`), Telegram links and email (`EMAIL`) |
| `malwarebazaar-threatfox` | MalwareBazaar & ThreatFox | `HASH`, `IP`, `DOMAIN`, `URL` | `abuse.ch` public APIs | Confirmed malware samples, C2 servers, tags and threat families |
| `telegram-public` | Telegram Public Channel Parser | `USERNAME` | `t.me/s/<handle>` | Name, description, subscriber count, avatar, mentions, links and crypto wallets from posts |
| `gleif-company` | GLEIF LEI legal entity registry | `COMPANY` | `api.gleif.org` v1 | LEI, jurisdiction, legal address, status and registration number |
| `pgp-keyserver` | PGP Keyserver Lookup | `EMAIL`, `USERNAME` | Ubuntu HKP Keyserver | PGP key fingerprints and associated UID emails (`EMAIL`) |
| `ens-resolver` | ENS / Web3 Name Resolver | `DOMAIN`, `CRYPTO_WALLET` | `api.ensideas.com` | Resolve `*.eth` ↔ `0x...` and retrieve the Web3 profile avatar |

## Additional providers (3)

| ID | `.env` variable | Types | Purpose |
|---|---|---|---|
| `hibp` | `HIBP_API_KEY` | `EMAIL` | Have I Been Pwned (public breach notifications) |
| `virustotal` | `VIRUSTOTAL_API_KEY` | `DOMAIN`, `IP`, `URL`, `HASH` | VirusTotal reputation and detections |
| `abuseipdb` | `ABUSEIPDB_API_KEY` | `IP` | AbuseIPDB abuse score |

## Add a provider

1.  Create `apps/api/src/modules/providers/integrations/<name>.provider.ts` and extend `BaseProvider` from `@osint/plugin-sdk`.
2.  Define `readonly meta: ProviderMetadata` with `name`, `displayName`, `supports` and `requiresApiKey`.
3.  Implement `protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>>`. Return `data` and, when needed, `relatedEntities` and `riskSignals`.
4.  Register the instance in `apps/api/src/modules/providers/provider.registry.ts`. It will appear in the API, provider page and board context menu.
