export type ProviderBlockId =
  | 'breaches'
  | 'socmint'
  | 'corp-sanctions'
  | 'crypto'
  | 'network'
  | 'web-recon'
  | 'threat-intel';

export interface ProviderBlockMeta {
  id: ProviderBlockId;
  title: string;
  shortTitle: string;
  description: string;
  accent: string;
  dotClass: string;
  order: number;
}

export interface ProviderLike {
  name: string;
  displayName: string;
  enabled: boolean;
  description?: string;
}

export interface ProviderBlockGroup<T extends ProviderLike = ProviderLike> {
  meta: ProviderBlockMeta;
  providers: T[];
  enabledCount: number;
}

export const PROVIDER_BLOCKS: Record<ProviderBlockId, ProviderBlockMeta> = {
  breaches: {
    id: 'breaches',
    title: 'Базы утечек и инфостилеры',
    shortTitle: 'Базы утечек',
    description: 'Агрегатор 14 баз, утечки email/ников, логи инфостилеров и дампы Pastebin',
    accent: '#fb7185',
    dotClass: 'bg-rose-400',
    order: 1,
  },
  socmint: {
    id: 'socmint',
    title: 'Ники, соцсети и контакты',
    shortTitle: 'SOCMINT',
    description: 'Профили, мессенджеры, SMTP-проверка почты, телефоны и PGP-ключи',
    accent: '#a78bfa',
    dotClass: 'bg-violet-400',
    order: 2,
  },
  'corp-sanctions': {
    id: 'corp-sanctions',
    title: 'Компании, персоны и санкции',
    shortTitle: 'Персоны / Компании',
    description: 'Санкционные списки, реестры компаний (GLEIF/SEC), ORCID, OpenAlex и Wikidata',
    accent: '#fbbf24',
    dotClass: 'bg-amber-400',
    order: 3,
  },
  crypto: {
    id: 'crypto',
    title: 'Криптовалюта и Web3',
    shortTitle: 'Крипто / Web3',
    description: 'Мультичейн-балансы, переводы, Etherscan и ENS-домены',
    accent: '#34d399',
    dotClass: 'bg-emerald-400',
    order: 4,
  },
  network: {
    id: 'network',
    title: 'Инфраструктура и сеть',
    shortTitle: 'Сеть / BGP',
    description: 'WHOIS, RDAP, DNS, GeoIP, BGP/ASN, PeeringDB, Reverse IP и VPN/Tor',
    accent: '#60a5fa',
    dotClass: 'bg-sky-400',
    order: 5,
  },
  'web-recon': {
    id: 'web-recon',
    title: 'Веб, сертификаты и архивы',
    shortTitle: 'Веб / Архивы',
    description: 'SSL/TLS, crt.sh, пассивные поддомены, Wayback, заголовки, технологии и трекеры',
    accent: '#38bdf8',
    dotClass: 'bg-cyan-400',
    order: 6,
  },
  'threat-intel': {
    id: 'threat-intel',
    title: 'Порты, уязвимости и угрозы',
    shortTitle: 'Угрозы / Порты',
    description: 'Shodan, Nmap/порты, CVE/KEV, VirusTotal, AbuseIPDB, DNSBL и ThreatFox',
    accent: '#fb923c',
    dotClass: 'bg-orange-400',
    order: 7,
  },
};

const PROVIDER_TO_BLOCK: Record<string, ProviderBlockId> = {
  // 1. Breach Databases & Infostealers
  'breach-databases-all': 'breaches',
  'xposedornot-breach': 'breaches',
  'hudsonrock-stealer': 'breaches',
  hibp: 'breaches',
  'github-email-leak': 'breaches',

  // 2. SOCMINT, Usernames, Emails & Phones
  'social-profiles-deep': 'socmint',
  'username-osint': 'socmint',
  sherlock: 'socmint',
  'telegram-public': 'socmint',
  'email-intel': 'socmint',
  holehe: 'socmint',
  'pgp-keyserver': 'socmint',
  'phone-intel': 'socmint',

  // 3. Corporate, Persons & Sanctions
  'person-public-intel': 'corp-sanctions',
  'opensanctions-corp': 'corp-sanctions',
  'gleif-company': 'corp-sanctions',
  'sec-edgar': 'corp-sanctions',

  // 4. Crypto & Web3
  'crypto-blockchain': 'crypto',
  'crypto-contract': 'crypto',
  'crypto-labels': 'crypto',
  'crypto-aml': 'crypto',
  etherscan: 'crypto',
  'ens-resolver': 'crypto',

  // 5. Network & Infrastructure
  whois: 'network',
  'rdap-whois': 'network',
  dns: 'network',
  'ip-geo': 'network',
  'bgp-asn': 'network',
  'bgpview-peeringdb': 'network',
  'reverse-ip-otx': 'network',
  'vpn-proxy-tor': 'network',

  // 6. Web, SSL & Passive Archives
  'ssl-cert': 'web-recon',
  crtsh: 'web-recon',
  'crtsh-history': 'web-recon',
  'passive-subdomains': 'web-recon',
  'http-headers': 'web-recon',
  'web-tech-trackers': 'web-recon',
  'favicon-hash': 'web-recon',
  'js-endpoint-miner': 'web-recon',
  'well-known-recon': 'web-recon',
  wayback: 'web-recon',
  'wayback-urls': 'web-recon',
  'wayback-diff': 'web-recon',
  'typosquat-dnstwist': 'web-recon',

  // 7. Ports, CVEs & Threat Intel
  shodan: 'threat-intel',
  'port-scan': 'threat-intel',
  'nvd-cisa-kev': 'threat-intel',
  virustotal: 'threat-intel',
  abuseipdb: 'threat-intel',
  'threat-intel': 'threat-intel',
  'dnsbl-blacklist': 'threat-intel',
  'malwarebazaar-threatfox': 'threat-intel',
};

export function getProviderBlockId(providerName: string): ProviderBlockId {
  const exact = PROVIDER_TO_BLOCK[providerName];
  if (exact) return exact;
  const lower = providerName.toLowerCase();
  if (/breach|leak|stealer|hibp|xposed|hudson|comb|dump/.test(lower)) return 'breaches';
  if (/crypto|eth|btc|sol|tron|wallet|ens|chain/.test(lower)) return 'crypto';
  if (/user|nick|social|telegram|email|mail|phone|pgp|holehe|sherlock/.test(lower)) return 'socmint';
  if (/sanction|corp|company|gleif|edgar|sec|person/.test(lower)) return 'corp-sanctions';
  if (/threat|malware|virus|abuse|shodan|port|nmap|cve|kev|dnsbl|rbl/.test(lower)) return 'threat-intel';
  if (/ssl|crt|wayback|http|web|favicon|js|subdomain|typosquat|well-known/.test(lower)) return 'web-recon';
  return 'network';
}

/**
 * Groups OSINT providers into logical categories, sorting enabled providers first
 * inside each block and preserving canonical category order.
 */
export function groupProvidersIntoBlocks<T extends ProviderLike>(
  providers: T[],
): ProviderBlockGroup<T>[] {
  const buckets = new Map<ProviderBlockId, T[]>();

  for (const prov of providers) {
    const blockId = getProviderBlockId(prov.name);
    const list = buckets.get(blockId) ?? [];
    list.push(prov);
    buckets.set(blockId, list);
  }

  const groups: ProviderBlockGroup<T>[] = [];
  for (const [blockId, list] of Array.from(buckets.entries())) {
    const sorted = [...list].sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
    groups.push({
      meta: PROVIDER_BLOCKS[blockId],
      providers: sorted,
      enabledCount: sorted.filter((p) => p.enabled).length,
    });
  }

  return groups.sort((a, b) => a.meta.order - b.meta.order);
}

export const ENTITY_KIND_LABELS: Record<string, string> = {
  IP: 'IP-адрес',
  DOMAIN: 'Домен',
  URL: 'URL / Ссылка',
  CRYPTO_WALLET: 'Крипто-кошелёк',
  USERNAME: 'Никнейм',
  EMAIL: 'Email',
  PHONE: 'Телефон',
  PERSON: 'Персона',
  COMPANY: 'Компания',
  ASN: 'ASN / Сеть',
  HASH: 'Хэш файла',
  SOCIAL_PROFILE: 'Соцпрофиль',
};
