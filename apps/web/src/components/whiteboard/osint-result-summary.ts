import type { ProviderResult } from '@/lib/api';

export type IntelTone = 'neutral' | 'emerald' | 'amber' | 'rose' | 'blue' | 'violet';

export interface IntelChip {
  id: string;
  label: string;
  tone: IntelTone;
  title?: string;
}

export interface IntelHighlight {
  key: string;
  label: string;
  value: string;
  provider: string;
  href?: string;
  tone?: IntelTone;
}

export interface EntityIntelSummary {
  chips: IntelChip[];
  highlights: IntelHighlight[];
  okCount: number;
  errorCount: number;
  totalCount: number;
  avatarUrl: string | null;
  screenshotUrl: string | null;
}

const PROVIDER_SHORT_NAMES: Record<string, string> = {
  'crypto-blockchain': 'Blockchain',
  'ens-resolver': 'ENS',
  'crypto-trace': 'Потоки',
  etherscan: 'Etherscan',
  'ip-geo': 'GeoIP',
  'vpn-proxy-tor': 'VPN/Tor',
  'port-scan': 'Порты',
  'dnsbl-blacklist': 'RBL',
  shodan: 'Shodan',
  whois: 'WHOIS',
  rdap: 'RDAP',
  'domain-intel': 'Домен',
  'tech-stack': 'Стек',
  'robots-wellknown': 'Well-Known',
  'github-commits': 'GitHub',
  'username-search': 'Профили',
  'email-intel': 'Email',
  'phone-intel': 'Телефон',
  virustotal: 'VirusTotal',
  hibp: 'Утечки',
  urlscan: 'URLScan',
  wayback: 'Wayback',
  subdomains: 'Поддомены',
  'ssl-cert': 'SSL',
};

const NOISY_KEYS = new Set([
  'input',
  'target',
  'queried_target',
  'address',
  'resolved_address',
  'display_name',
  'explorer_url',
  'all_explorers',
  'chains_scanned',
  'raw',
  'text',
  'screenshot_url',
  'urlscan_screenshot',
  'avatar_url',
  'ref',
  'status',
]);

export function shortProviderName(provider: string): string {
  const key = provider.toLowerCase().trim();
  if (PROVIDER_SHORT_NAMES[key]) return PROVIDER_SHORT_NAMES[key];
  return provider.replace(/[-_]/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

function asObj(data: unknown): Record<string, unknown> {
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
}

function str(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function strList(v: unknown): string[] {
  if (Array.isArray(v)) {
    return v
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (typeof item === 'number') return String(item);
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return str(obj.name ?? obj.label ?? obj.platform ?? obj.site ?? obj.email ?? obj.domain ?? obj.port ?? '');
        }
        return '';
      })
      .filter(Boolean);
  }
  if (typeof v === 'string' && v.trim()) {
    return v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function safeUrl(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function formatUsd(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  if (amount >= 1) return `$${amount.toFixed(2)}`;
  if (amount > 0) return `$${amount.toFixed(4)}`;
  return '$0';
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}K`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function addUniqueChip(chips: IntelChip[], chip: IntelChip) {
  if (!chip.label) return;
  if (chips.some((c) => c.id === chip.id || c.label.toLowerCase() === chip.label.toLowerCase())) return;
  chips.push(chip);
}

function addUniqueHighlight(highlights: IntelHighlight[], item: IntelHighlight) {
  if (!item.value) return;
  if (highlights.some((h) => h.label === item.label && h.value === item.value)) return;
  highlights.push(item);
}

export function extractEntityIntel(results: ProviderResult[]): EntityIntelSummary {
  const chips: IntelChip[] = [];
  const highlights: IntelHighlight[] = [];
  let okCount = 0;
  let errorCount = 0;
  let avatarUrl: string | null = null;
  let screenshotUrl: string | null = null;

  for (const res of results) {
    if (res.status === 'OK') okCount += 1;
    else if (res.status === 'ERROR') errorCount += 1;

    const d = asObj(res.data);
    if (!avatarUrl) avatarUrl = safeUrl(d.avatar_url);
    if (!screenshotUrl) screenshotUrl = safeUrl(d.screenshot_url ?? d.urlscan_screenshot);
    if (res.status !== 'OK' || Object.keys(d).length === 0) continue;

    const prov = res.provider;
    const provLow = prov.toLowerCase();

    // 1. CRYPTO / BLOCKCHAIN
    const usd = num(d.total_portfolio_usd ?? d.balance_usd ?? d.usd_value);
    const txCount = num(d.total_tx_count ?? d.tx_count ?? d.transactions_count);
    const chains = strList(d.active_chains);
    const primaryChain = str(d.primary_chain ?? d.chain);
    const tokens = strList(d.eth_erc20_tokens ?? d.tokens);
    const addrType = str(d.address_type);
    const ensName = str(d.ens_name ?? d.resolved_name ?? d.reverse_ens);

    if (usd !== null) {
      addUniqueChip(chips, {
        id: 'crypto-usd',
        label: formatUsd(usd),
        tone: usd >= 100 ? 'emerald' : usd > 0 ? 'blue' : 'neutral',
        title: `Баланс портфеля: $${usd.toFixed(2)}`,
      });
      addUniqueHighlight(highlights, {
        key: 'total_portfolio_usd',
        label: 'Баланс (USD)',
        value: `$${usd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
        provider: prov,
        tone: usd >= 100 ? 'emerald' : 'neutral',
      });
    }

    if (txCount !== null) {
      addUniqueChip(chips, {
        id: 'crypto-tx',
        label: `${formatCount(txCount)} tx`,
        tone: txCount <= 1 ? 'amber' : 'neutral',
        title: `Всего транзакций: ${txCount}`,
      });
      addUniqueHighlight(highlights, {
        key: 'total_tx_count',
        label: 'Транзакции',
        value: `${txCount}`,
        provider: prov,
      });
    }

    if (chains.length > 0 || primaryChain) {
      const chainText = chains.length > 0 ? chains.slice(0, 3).join('+') : primaryChain;
      addUniqueChip(chips, {
        id: 'crypto-chains',
        label: chainText,
        tone: 'blue',
        title: `Активные сети: ${chains.length > 0 ? chains.join(', ') : primaryChain}`,
      });
      if (d.active_chain_balances && typeof d.active_chain_balances === 'object') {
        const entries = Object.entries(d.active_chain_balances as Record<string, unknown>);
        for (const [k, v] of entries.slice(0, 3)) {
          addUniqueHighlight(highlights, {
            key: `chain-${k}`,
            label: `Сеть ${k}`,
            value: str(v),
            provider: prov,
          });
        }
      }
    }

    if (ensName && !/^0x[a-f0-9]{4,}/i.test(ensName)) {
      addUniqueChip(chips, {
        id: 'crypto-ens',
        label: ensName,
        tone: 'violet',
        title: `ENS / Web3 имя: ${ensName}`,
      });
      addUniqueHighlight(highlights, {
        key: 'ens',
        label: 'ENS / Web3',
        value: ensName,
        provider: prov,
        tone: 'violet',
      });
    }

    if (tokens.length > 0) {
      addUniqueChip(chips, {
        id: 'crypto-tokens',
        label: `${tokens.length} ток.`,
        tone: 'violet',
        title: `Токены: ${tokens.slice(0, 5).join(', ')}`,
      });
      addUniqueHighlight(highlights, {
        key: 'tokens',
        label: `Токены (${tokens.length})`,
        value: tokens.slice(0, 4).join(' · '),
        provider: prov,
      });
    }

    if (addrType && addrType !== 'EOA Wallet') {
      addUniqueHighlight(highlights, {
        key: 'address_type',
        label: 'Тип адреса',
        value: addrType,
        provider: prov,
        tone: 'amber',
      });
    }

    const explorerHref = safeUrl(d.explorer_url);
    if (explorerHref) {
      addUniqueHighlight(highlights, {
        key: 'explorer_url',
        label: 'Explorer',
        value: new URL(explorerHref).hostname,
        href: explorerHref,
        provider: prov,
        tone: 'blue',
      });
    }

    // 2. IP / GEO / VPN / PORTS / RBL / SHODAN
    const city = str(d.city);
    const country = str(d.country_code ?? d.country);
    const loc = str(d.location) || [city, country].filter(Boolean).join(', ');
    if (loc) {
      addUniqueChip(chips, {
        id: 'geo-loc',
        label: loc.length > 18 ? `${loc.slice(0, 17)}…` : loc,
        tone: 'blue',
        title: `Геолокация: ${loc}`,
      });
      addUniqueHighlight(highlights, {
        key: 'location',
        label: 'Локация',
        value: loc,
        provider: prov,
      });
    }

    const isp = str(d.isp ?? d.org ?? d.as_org);
    const asn = str(d.asn);
    if (isp || asn) {
      const netLabel = isp || asn;
      addUniqueHighlight(highlights, {
        key: 'isp',
        label: 'Провайдер / ASN',
        value: asn && isp && !isp.includes(asn) ? `${asn} · ${isp}` : netLabel,
        provider: prov,
      });
    }

    const isTor = d.is_tor === true || d.tor === true;
    const isVpn = d.is_vpn === true || d.vpn === true;
    const isProxy = d.is_proxy === true || d.proxy === true;
    const isHosting = d.is_hosting === true || d.hosting === true || d.is_datacenter === true;
    if (isTor) {
      addUniqueChip(chips, { id: 'net-tor', label: 'TOR', tone: 'rose', title: 'Обнаружен узел Tor' });
      addUniqueHighlight(highlights, { key: 'anonymizer', label: 'Анонимайзер', value: 'Tor Exit Node', provider: prov, tone: 'rose' });
    } else if (isVpn || isProxy) {
      const tag = isVpn && isProxy ? 'VPN/Proxy' : isVpn ? 'VPN' : 'Proxy';
      addUniqueChip(chips, { id: 'net-vpn', label: tag, tone: 'amber', title: `Обнаружен ${tag}` });
      addUniqueHighlight(highlights, { key: 'anonymizer', label: 'Анонимайзер', value: tag, provider: prov, tone: 'amber' });
    } else if (isHosting) {
      addUniqueChip(chips, { id: 'net-host', label: 'Hosting', tone: 'neutral', title: 'Дата-центр / хостинг' });
    }

    const openPorts = strList(d.open_ports ?? d.ports);
    if (openPorts.length > 0) {
      const shortPorts = openPorts.slice(0, 4).join(',');
      addUniqueChip(chips, {
        id: 'net-ports',
        label: `:${shortPorts}${openPorts.length > 4 ? '+' : ''}`,
        tone: 'amber',
        title: `Открытые порты: ${openPorts.join(', ')}`,
      });
      addUniqueHighlight(highlights, {
        key: 'open_ports',
        label: 'Открытые порты',
        value: openPorts.join(', '),
        provider: prov,
        tone: 'amber',
      });
    }

    const rblStatus = str(d.status).toUpperCase();
    const rblCount = num(d.blacklisted_count);
    if (provLow.includes('dnsbl') || rblCount !== null) {
      if (rblCount && rblCount > 0) {
        addUniqueChip(chips, { id: 'rbl-bad', label: `RBL ${rblCount}`, tone: 'rose', title: `В спам-листах: ${rblCount}` });
        addUniqueHighlight(highlights, { key: 'rbl', label: 'Блеклисты', value: `Найден в ${rblCount} списках`, provider: prov, tone: 'rose' });
      } else if (rblStatus === 'CLEAN' || rblCount === 0) {
        addUniqueChip(chips, { id: 'rbl-ok', label: 'CLEAN', tone: 'emerald', title: 'Чист по DNSBL блеклистам' });
      }
    }

    const vulns = strList(d.vulns);
    if (vulns.length > 0) {
      addUniqueChip(chips, { id: 'shodan-vulns', label: `CVE: ${vulns.length}`, tone: 'rose', title: vulns.slice(0, 5).join(', ') });
      addUniqueHighlight(highlights, { key: 'vulns', label: 'Уязвимости (CVE)', value: vulns.slice(0, 4).join(', '), provider: prov, tone: 'rose' });
    }

    // 3. DOMAIN / WEB / TECH STACK
    const techs = strList(d.technologies ?? d.tech_stack ?? d.frameworks);
    if (techs.length > 0) {
      addUniqueChip(chips, {
        id: 'web-tech',
        label: techs[0],
        tone: 'blue',
        title: `Технологии: ${techs.join(', ')}`,
      });
      addUniqueHighlight(highlights, {
        key: 'technologies',
        label: 'Технологии',
        value: techs.slice(0, 6).join(', '),
        provider: prov,
      });
    }

    const subdomains = strList(d.subdomains);
    const subCount = num(d.subdomains_count) ?? (subdomains.length > 0 ? subdomains.length : null);
    if (subCount !== null && subCount > 0) {
      addUniqueChip(chips, { id: 'web-subs', label: `${subCount} поддом.`, tone: 'violet', title: `Найдено поддоменов: ${subCount}` });
      addUniqueHighlight(highlights, {
        key: 'subdomains',
        label: `Поддомены (${subCount})`,
        value: subdomains.length > 0 ? subdomains.slice(0, 4).join(', ') : `${subCount}`,
        provider: prov,
      });
    }

    const registrar = str(d.registrar);
    if (registrar) {
      addUniqueHighlight(highlights, { key: 'registrar', label: 'Регистратор', value: registrar, provider: prov });
    }

    // 4. USERNAME / EMAIL / BREACHES / PHONE
    const profiles = strList(d.found_profiles ?? d.profiles ?? d.accounts ?? d.found);
    const foundCount = num(d.found_count ?? d.profiles_found) ?? (profiles.length > 0 ? profiles.length : null);
    if (foundCount !== null && foundCount > 0) {
      addUniqueChip(chips, {
        id: 'osint-profiles',
        label: `${foundCount} проф.`,
        tone: 'emerald',
        title: profiles.length > 0 ? `Платформы: ${profiles.slice(0, 8).join(', ')}` : `Найдено профилей: ${foundCount}`,
      });
      addUniqueHighlight(highlights, {
        key: 'profiles',
        label: `Профили (${foundCount})`,
        value: profiles.length > 0 ? profiles.slice(0, 5).join(', ') : `${foundCount}`,
        provider: prov,
        tone: 'emerald',
      });
    }

    const breaches = strList(d.breaches ?? d.leaks);
    const breachCount = num(d.breach_count ?? d.leaks_count) ?? (breaches.length > 0 ? breaches.length : null);
    if (breachCount !== null && breachCount > 0) {
      addUniqueChip(chips, {
        id: 'osint-breaches',
        label: `Утечки: ${breachCount}`,
        tone: 'rose',
        title: breaches.length > 0 ? `Базы: ${breaches.slice(0, 6).join(', ')}` : `Найдено утечек: ${breachCount}`,
      });
      addUniqueHighlight(highlights, {
        key: 'breaches',
        label: `Утечки (${breachCount})`,
        value: breaches.length > 0 ? breaches.slice(0, 5).join(', ') : `${breachCount}`,
        provider: prov,
        tone: 'rose',
      });
    }

    const carrier = str(d.carrier ?? d.operator);
    if (carrier) {
      addUniqueChip(chips, { id: 'phone-carrier', label: carrier.slice(0, 16), tone: 'blue', title: `Оператор: ${carrier}` });
      addUniqueHighlight(highlights, { key: 'carrier', label: 'Оператор', value: carrier, provider: prov });
    }
    const tgProbe = asObj(d.telegram_probe);
    if (tgProbe.found === true) {
      const tgLabel = str(tgProbe.username) ? `TG @${str(tgProbe.username)}` : 'TG найден';
      addUniqueChip(chips, { id: 'phone-tg-found', label: tgLabel.slice(0, 18), tone: 'emerald', title: `Публичный Telegram-профиль: ${str(tgProbe.name) || tgLabel}` });
      addUniqueHighlight(highlights, { key: 'tg-phone', label: 'Telegram', value: [str(tgProbe.name), str(tgProbe.username) ? `@${str(tgProbe.username)}` : ''].filter(Boolean).join(' · ') || 'Публичный профиль', provider: prov });
    }
    const phoneSocialHits = num(d.social_hits_count);
    if (phoneSocialHits !== null && phoneSocialHits > 0) {
      addUniqueChip(chips, {
        id: 'phone-socials',
        label: `Соцсети: ${phoneSocialHits}`,
        tone: 'violet',
        title: `Найдено упоминаний в соцсетях и мессенджерах: ${phoneSocialHits}`,
      });
      const platforms = strList(d.found_platforms);
      if (platforms.length > 0) {
        addUniqueHighlight(highlights, { key: 'phone-platforms', label: 'Соцсети / Мессенджеры', value: platforms.slice(0, 6).join(', '), provider: prov });
      }
    }
    if (d.is_disposable_sms === true) {
      addUniqueChip(chips, { id: 'phone-burner', label: 'Вирт. номер', tone: 'rose', title: 'Номер обнаружен на публичных сайтах одноразовых / виртуальных SMS-номеров' });
    } else if (str(d.line_type).toUpperCase() === 'VOIP') {
      addUniqueChip(chips, { id: 'phone-voip', label: 'VoIP / Вирт.', tone: 'amber', title: 'Номер относится к виртуальному / VoIP-диапазону' });
    }
    const orgName = str(d.organization_name);
    if (orgName) {
      addUniqueChip(chips, { id: 'phone-osm-org', label: orgName.slice(0, 18), tone: 'emerald', title: `Организация (OpenStreetMap): ${orgName}` });
      addUniqueHighlight(highlights, { key: 'phone-osm-org', label: 'Организация (OSM)', value: orgName, provider: prov });
    }

    // 4b. PERSON & CROSS-PLATFORM SOCMINT & TELEGRAM
    const idConf = num(d.identity_confidence);
    if (idConf !== null && idConf >= 50) {
      addUniqueChip(chips, {
        id: 'socmint-conf',
        label: `Совп. ${idConf}%`,
        tone: idConf >= 75 ? 'emerald' : 'amber',
        title: `Кросс-платформенная уверенность совпадения личности: ${idConf}%`,
      });
    }
    const translit = str(d.transliterated_name);
    if (translit) {
      addUniqueHighlight(highlights, { key: 'translit', label: 'Транслитерация', value: translit, provider: prov });
    }
    const totalMatches = num(d.total_matches);
    if (totalMatches !== null && totalMatches > 0) {
      addUniqueChip(chips, {
        id: 'person-matches',
        label: `${totalMatches} совп.`,
        tone: 'emerald',
        title: `Найдено публичных записей по персоне: ${totalMatches}`,
      });
    }
    const wikiObj = asObj(d.wikipedia);
    if (str(wikiObj.extract)) {
      addUniqueChip(chips, { id: 'person-wiki', label: 'Wikipedia', tone: 'blue', title: str(wikiObj.title) });
      addUniqueHighlight(highlights, {
        key: 'wikipedia',
        label: 'Wikipedia',
        value: str(wikiObj.description) || str(wikiObj.extract).slice(0, 110),
        href: safeUrl(wikiObj.url) ?? undefined,
        provider: prov,
      });
    }
    const candHandles = strList(d.candidate_handles);
    if (candHandles.length > 0) {
      addUniqueHighlight(highlights, {
        key: 'candidate_handles',
        label: 'Вероятные ники',
        value: candHandles.slice(0, 5).join(', '),
        provider: prov,
      });
    }
    const bioWallets = strList(d.bio_wallets);
    if (bioWallets.length > 0) {
      addUniqueChip(chips, { id: 'bio-wallets', label: `${bioWallets.length} кошел.`, tone: 'amber', title: `Кошельки в био: ${bioWallets.join(', ')}` });
      addUniqueHighlight(highlights, { key: 'bio_wallets', label: 'Кошельки в био', value: bioWallets.slice(0, 2).join(', '), provider: prov });
    }
    if (provLow === 'telegram-public' && d.found === true) {
      const tgType = str(d.account_type);
      const tgMembers = str(d.members_or_status);
      if (d.is_scam === true) {
        addUniqueChip(chips, { id: 'tg-scam', label: 'TG SCAM', tone: 'rose', title: 'Официальная метка SCAM в Telegram' });
      } else if (tgType) {
        addUniqueChip(chips, { id: 'tg-type', label: `TG ${tgType}`, tone: 'blue', title: tgMembers || tgType });
      }
      if (tgMembers) {
        addUniqueHighlight(highlights, { key: 'tg_members', label: 'Telegram статус', value: tgMembers, provider: prov });
      }
    }

    // 5. FALLBACK: if this provider produced no specialized highlights yet, extract up to 3 clean fields
    const hasProviderHighlight = highlights.some((h) => h.provider === prov);
    if (!hasProviderHighlight) {
      let added = 0;
      for (const [k, v] of Object.entries(d)) {
        if (added >= 3) break;
        if (NOISY_KEYS.has(k.toLowerCase())) continue;
        const val = Array.isArray(v)
          ? strList(v).slice(0, 3).join(', ')
          : typeof v === 'boolean'
            ? (v ? 'Да' : 'Нет')
            : str(v);
        if (!val || val.length > 140) continue;
        addUniqueHighlight(highlights, {
          key: k,
          label: k.replace(/_/g, ' '),
          value: val,
          provider: prov,
        });
        added += 1;
      }
    }
  }

  return {
    chips: chips.slice(0, 4),
    highlights: highlights.slice(0, 10),
    okCount,
    errorCount,
    totalCount: results.length,
    avatarUrl,
    screenshotUrl,
  };
}
