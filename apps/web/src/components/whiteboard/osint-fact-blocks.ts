import type { GraphNode } from '@/lib/api';

export type FactTone = 'neutral' | 'emerald' | 'amber' | 'rose' | 'blue' | 'violet';

export interface FactItem {
  label: string;
  value: string;
  tone?: FactTone;
  href?: string;
  hostname?: string;
  badge?: string;
}

export interface ExtractedFactBlock {
  categoryKey:
    | 'ports'
    | 'stack'
    | 'ssl'
    | 'dns'
    | 'threats'
    | 'archive'
    | 'phone'
    | 'messengers'
    | 'socials'
    | 'crypto'
    | 'email'
    | 'corp';
  title: string;
  category: string;
  relation: string;
  color: string;
  items: FactItem[];
}

const PORT_SERVICE_NAMES: Record<number, string> = {
  21: 'FTP',
  22: 'SSH',
  23: 'Telnet',
  25: 'SMTP',
  53: 'DNS',
  80: 'HTTP',
  110: 'POP3',
  143: 'IMAP',
  443: 'HTTPS',
  445: 'SMB',
  465: 'SMTPS',
  587: 'Submission',
  993: 'IMAPS',
  995: 'POP3S',
  1433: 'MSSQL',
  3306: 'MySQL',
  3389: 'RDP',
  5432: 'PostgreSQL',
  6379: 'Redis',
  8080: 'HTTP-Alt',
  8443: 'HTTPS-Alt',
  9200: 'Elasticsearch',
  27017: 'MongoDB',
};

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function str(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function cleanCpe(cpe: string): string {
  const parts = cpe.replace(/^cpe:2\.3:/i, '').replace(/^cpe:\//i, '').split(':').filter(Boolean);
  if (parts.length >= 4) {
    const product = parts[2].replace(/_/g, ' ');
    const version = parts[3] && parts[3] !== '*' && parts[3] !== '-' ? parts[3] : '';
    const pretty = product.replace(/\b\w/g, (m) => m.toUpperCase());
    return version ? `${pretty} ${version}` : pretty;
  }
  if (parts.length >= 3) {
    return parts[2].replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  }
  return cpe;
}

export function normalizeGraphValue(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '')
    .replace(/\.+$/, '');
}

function isAlreadyOnGraph(val: string, connectedValues: Set<string>): boolean {
  const norm = normalizeGraphValue(val);
  if (!norm) return true;
  return connectedValues.has(norm);
}

function safeFactHref(raw: string): string | undefined {
  const s = raw.trim();
  if (!s || /[\u0000-\u001F\u007F]/.test(s)) return undefined;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'viber:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function extractHost(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase() || undefined;
  } catch {
    return undefined;
  }
}

function shortLinkDisplay(url: string): string {
  if (/^viber:\/\//i.test(url)) {
    const num = url.match(/number=([^&]+)/i)?.[1];
    if (!num) return 'viber://chat';
    try {
      return decodeURIComponent(num);
    } catch {
      return num;
    }
  }
  if (/^skype:/i.test(url)) {
    return url.replace(/^skype:/i, '').replace(/\?.*$/, '');
  }
  return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').slice(0, 44);
}

function pushUnique(
  items: FactItem[],
  label: string,
  value: string,
  tone: FactTone = 'neutral',
  extra?: { href?: string; hostname?: string; badge?: string },
) {
  const cleanVal = value.trim();
  if (!cleanVal) return;
  if (items.some((i) => i.label === label && i.value.toLowerCase() === cleanVal.toLowerCase())) return;
  items.push({
    label,
    value: cleanVal,
    tone,
    ...(extra?.href ? { href: extra.href } : {}),
    ...(extra?.hostname ? { hostname: extra.hostname } : {}),
    ...(extra?.badge ? { badge: extra.badge } : {}),
  });
}

function parseValidPort(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 65535) return null;
  return num;
}

/**
 * Extracts clean, structured, non-JSON INFO fact cards from an entity's provider results.
 * Automatically filters out values (IPs, domains, emails, ASNs, orgs) that are ALREADY
 * represented as connected entity cards on the graph so there is zero duplication.
 */
export function extractEntityFactBlocks(
  node: GraphNode,
  connectedValues: Set<string>,
): ExtractedFactBlock[] {
  const okResults = (node.results ?? []).filter((r) => r.status === 'OK' && r.data);
  if (okResults.length === 0) return [];

  // Normalize connected values set defensively (strips trailing dots, schemes, slashes)
  const normalizedConnected = new Set<string>();
  connectedValues.forEach((v) => {
    const n = normalizeGraphValue(v);
    if (n) normalizedConnected.add(n);
  });

  const portsByNum = new Map<number, string>();
  const cpeSet = new Set<string>();
  const techSet = new Set<string>();
  const trackerSet = new Set<string>();
  const missingSecSet = new Set<string>();
  const sanSet = new Set<string>();
  const nsSet = new Set<string>();
  const mxSet = new Set<string>();
  const vulnSet = new Set<string>();
  const endpointSet = new Set<string>();
  const flagSet = new Set<string>();

  const stackItems: FactItem[] = [];
  let bestHttpStatus = '';
  let bestHttpTitle = '';
  const sslItems: FactItem[] = [];
  const dnsItems: FactItem[] = [];
  const threatItems: FactItem[] = [];
  const archiveItems: FactItem[] = [];
  const phoneItems: FactItem[] = [];
  const messengerItems: FactItem[] = [];
  const socialItems: FactItem[] = [];
  const cryptoItems: FactItem[] = [];
  const emailItems: FactItem[] = [];
  const corpItems: FactItem[] = [];
  const platformSet = new Set<string>();
  const discoveredUserSet = new Set<string>();
  const discoveredEmailSet = new Set<string>();
  const registeredServiceSet = new Set<string>();
  const cryptoLabelSet = new Set<string>();

  for (const res of okResults) {
    const d = asObj(res.data);

    // 1. PORTS & SERVICES (shodan, port-scan)
    const rawPorts = Array.isArray(d.ports)
      ? d.ports
      : Array.isArray(d.open_ports)
        ? d.open_ports
        : Array.isArray(d.openPorts)
          ? d.openPorts
          : [];
    for (const p of rawPorts) {
      if (typeof p === 'number' || typeof p === 'string') {
        const num = parseValidPort(p);
        if (num !== null) {
          const svc = PORT_SERVICE_NAMES[num] ?? 'TCP';
          const prev = portsByNum.get(num);
          if (!prev || prev === 'TCP') portsByNum.set(num, svc);
        }
      } else if (p && typeof p === 'object') {
        const po = p as Record<string, unknown>;
        const num = parseValidPort(po.port);
        if (num !== null) {
          const svc = (str(po.service ?? po.banner) || PORT_SERVICE_NAMES[num] || 'TCP').slice(0, 18);
          const prev = portsByNum.get(num);
          if (!prev || prev === 'TCP') portsByNum.set(num, svc);
        }
      }
    }

    if (Array.isArray(d.cpes)) {
      for (const c of d.cpes) {
        if (typeof c === 'string' && c.trim()) cpeSet.add(cleanCpe(c.trim()));
      }
    }

    // 2. WEB STACK, HEADERS & TRACKERS
    const serverHdr = str(d.server ?? asObj(d.headers).server);
    if (serverHdr) pushUnique(stackItems, 'Веб-сервер', serverHdr, 'blue');
    const poweredBy = str(d.x_powered_by ?? d.powered_by ?? asObj(d.headers)['x-powered-by']);
    if (poweredBy) pushUnique(stackItems, 'Платформа', poweredBy, 'neutral');
    const httpStatus = str(d.status_code ?? d.http_status);
    if (httpStatus) {
      const title = str(d.page_title ?? d.title);
      if (!bestHttpStatus) bestHttpStatus = httpStatus;
      if (title && !bestHttpTitle) bestHttpTitle = title;
    }
    if (Array.isArray(d.tech_details)) {
      for (const td of d.tech_details) {
        const name = str(asObj(td).name);
        if (name) techSet.add(name);
      }
    }
    const techs = Array.isArray(d.technologies)
      ? d.technologies
      : Array.isArray(d.detected_technologies)
        ? d.detected_technologies
        : [];
    for (const t of techs) {
      const name = typeof t === 'string' ? t.trim() : str(asObj(t).name);
      if (name) techSet.add(name);
    }
    const trackers = Array.isArray(d.trackers) ? d.trackers : [];
    for (const t of trackers) {
      const name = typeof t === 'string' ? t.trim() : str(asObj(t).id ?? asObj(t).value ?? asObj(t).name);
      if (name) trackerSet.add(name);
    }
    const missingSec = Array.isArray(d.missing_security_headers) ? d.missing_security_headers : [];
    for (const h of missingSec) {
      const hs = str(h);
      if (hs) missingSecSet.add(hs);
    }

    // 3. SSL / TLS
    const issuerObj = asObj(d.issuer);
    const issuer = str(d.issuer) || str(issuerObj.O) || str(issuerObj.CN);
    if (issuer && !isAlreadyOnGraph(issuer, normalizedConnected)) {
      pushUnique(sslItems, 'Издатель', issuer.slice(0, 60), 'emerald');
    }
    const subjectObj = asObj(d.subject);
    const subjectCn = str(d.subject_cn ?? d.common_name) || str(subjectObj.CN);
    if (subjectCn && !isAlreadyOnGraph(subjectCn, normalizedConnected)) {
      pushUnique(sslItems, 'CN', subjectCn, 'blue');
    }
    const validTo = str(d.valid_to ?? d.not_after ?? d.expires_at);
    if (validTo) pushUnique(sslItems, 'Действует до', validTo.slice(0, 16), 'neutral');
    const sans = Array.isArray(d.sans) ? d.sans : Array.isArray(d.alt_names) ? d.alt_names : [];
    for (const s of sans) {
      const sv = str(s);
      if (sv && !isAlreadyOnGraph(sv, normalizedConnected)) sanSet.add(sv);
    }

    // 4. DNS, NETWORK & GEO (strictly skipping values already linked on the graph!)
    const prefix = str(d.announced_prefix ?? d.cidr ?? d.prefix);
    if (prefix && !isAlreadyOnGraph(prefix, normalizedConnected)) {
      pushUnique(dnsItems, 'Подсеть', prefix, 'blue');
    }
    const country = res.provider === 'phone-intel' ? '' : str(d.country ?? d.country_name);
    const city = res.provider === 'phone-intel' ? '' : str(d.city);
    if (country || city) {
      pushUnique(dnsItems, 'Локация', [city, country].filter(Boolean).join(', '), 'neutral');
    }
    const isp = str(d.isp ?? d.org ?? d.holder);
    if (isp && !isAlreadyOnGraph(isp, normalizedConnected)) {
      pushUnique(dnsItems, 'Провайдер', isp.slice(0, 56), 'neutral');
    }
    if (d.is_vpn === true || d.vpn === true) flagSet.add('VPN');
    if (d.is_proxy === true || d.proxy === true) flagSet.add('Proxy');
    if (d.is_tor === true || d.tor === true) flagSet.add('Tor');
    if (d.is_hosting === true || d.hosting === true || d.is_datacenter === true) flagSet.add('Hosting/VPS');

    const nsRecords = Array.isArray(d.ns ?? d.ns_records) ? ((d.ns ?? d.ns_records) as unknown[]) : [];
    for (const n of nsRecords) {
      const nv = str(n).replace(/\.+$/, '');
      if (nv && !isAlreadyOnGraph(nv, normalizedConnected)) nsSet.add(nv);
    }
    const mxRecords = Array.isArray(d.mx ?? d.mx_records) ? ((d.mx ?? d.mx_records) as unknown[]) : [];
    for (const m of mxRecords) {
      const mv = (typeof m === 'string' ? m.trim() : str(asObj(m).exchange ?? asObj(m).host)).replace(/\.+$/, '');
      if (mv && !isAlreadyOnGraph(mv, normalizedConnected)) mxSet.add(mv);
    }
    const spf = str(d.spf);
    if (spf) pushUnique(dnsItems, 'SPF', spf.slice(0, 56), 'emerald');
    const dmarc = str(d.dmarc);
    if (dmarc) pushUnique(dnsItems, 'DMARC', dmarc.slice(0, 56), 'emerald');

    // 5. THREATS, CVEs & REPUTATION
    const vulns = Array.isArray(d.vulns) ? d.vulns : Array.isArray(d.cves) ? d.cves : [];
    for (const v of vulns) {
      const vv = typeof v === 'string' ? v.trim() : str(asObj(v).id ?? asObj(v).cve);
      if (vv) vulnSet.add(vv);
    }
    if (typeof d.blacklisted_count === 'number' && Number.isFinite(d.blacklisted_count)) {
      const rawChecked = Number(d.checked_lists);
      const checked = Number.isFinite(rawChecked) && rawChecked > 0 ? rawChecked : 8;
      pushUnique(
        threatItems,
        'DNSBL / RBL',
        d.blacklisted_count > 0 ? `В ${d.blacklisted_count} из ${checked} списков` : `Чисто (0/${checked})`,
        d.blacklisted_count > 0 ? 'rose' : 'emerald',
      );
    }
    if (Array.isArray(d.breaches) && d.breaches.length > 0) {
      const bNames = d.breaches
        .map((b) => (typeof b === 'string' ? b.trim() : str(asObj(b).name ?? asObj(b).title)))
        .filter(Boolean);
      const summary = bNames.length > 0 ? `${d.breaches.length} баз: ${bNames.slice(0, 4).join(', ')}` : `${d.breaches.length} баз`;
      pushUnique(threatItems, 'Утечки', summary, 'rose');
    }
    if (typeof d.stealer_logs_count === 'number' && d.stealer_logs_count > 0) {
      pushUnique(threatItems, 'Стиллеры', `${d.stealer_logs_count} лог(ов)`, 'rose');
    }

    // 6. ARCHIVE & ENDPOINTS
    const wbSnapshots = Number(d.total_snapshots ?? d.snapshots_count ?? d.snapshot_count ?? 0);
    if (Number.isFinite(wbSnapshots) && wbSnapshots > 0) {
      pushUnique(archiveItems, 'Wayback снимки', String(wbSnapshots), 'blue');
    }
    const jsEndpoints = Array.isArray(d.endpoints ?? d.api_endpoints) ? ((d.endpoints ?? d.api_endpoints) as unknown[]) : [];
    for (const ep of jsEndpoints) {
      const es = str(ep);
      if (es) endpointSet.add(es);
    }
    const subCount = Number(d.subdomains_count ?? (Array.isArray(d.subdomains) ? d.subdomains.length : 0));
    if (Number.isFinite(subCount) && subCount > 0) {
      pushUnique(archiveItems, 'Поддомены', `найдено ${subCount}`, 'blue');
    }

    // 7. PHONE TELECOM, MESSENGERS & SOCMINT PROFILES
    const isPhoneData = res.provider === 'phone-intel' || Boolean(d.e164 || d.dial_code || Array.isArray(d.messengers));
    if (isPhoneData) {
      const e164 = str(d.e164);
      if (e164 && !isAlreadyOnGraph(e164, normalizedConnected)) {
        pushUnique(phoneItems, 'E.164', e164, 'blue');
      }
      const pCountry = str(d.country);
      const pIso = str(d.iso_code);
      if (pCountry && pCountry !== 'Unknown') {
        pushUnique(phoneItems, 'Страна', pIso && pIso !== 'N/A' ? `${pCountry} (${pIso})` : pCountry, 'neutral');
      }
      const pTz = str(d.timezone);
      if (pTz && pTz !== 'Unknown') {
        pushUnique(phoneItems, 'Часовой пояс', pTz, 'neutral');
      }
      const pCarrier = str(d.carrier);
      if (pCarrier && pCarrier !== 'Unknown' && !isAlreadyOnGraph(pCarrier, normalizedConnected)) {
        pushUnique(phoneItems, 'Оператор', pCarrier, 'blue');
      }
      const lineType = str(d.line_type);
      if (lineType && lineType !== 'UNKNOWN') {
        pushUnique(
          phoneItems,
          'Тип линии',
          lineType === 'VOIP' ? 'VoIP / Вирт.' : lineType === 'MOBILE' ? 'Мобильный' : lineType,
          lineType === 'VOIP' ? 'amber' : 'emerald',
        );
      }
      if (d.is_disposable_sms === true) {
        pushUnique(phoneItems, 'SMS-приёмник', 'Вирт. номер (публичный)', 'rose');
      }
      const orgName = str(d.organization_name);
      if (orgName && !isAlreadyOnGraph(orgName, normalizedConnected)) {
        const firstOsm = Array.isArray(d.osm_businesses) && d.osm_businesses.length > 0 ? asObj(d.osm_businesses[0]) : {};
        const osmHref = safeFactHref(str(firstOsm.osmUrl));
        pushUnique(
          phoneItems,
          'Организация',
          orgName,
          'emerald',
          osmHref ? { href: osmHref, hostname: 'openstreetmap.org', badge: 'OSM' } : undefined,
        );
      }
      if (Array.isArray(d.enum_records) && d.enum_records.length > 0) {
        pushUnique(phoneItems, 'ENUM SIP', str(d.enum_records[0]).slice(0, 60), 'blue');
      }
    }

    if (Array.isArray(d.messengers)) {
      for (const entry of d.messengers) {
        const m = asObj(entry);
        const plat = str(m.platform);
        const st = str(m.status).toUpperCase();
        const note = str(m.note);
        const href = safeFactHref(str(m.url));
        if (!href) continue;
        const isLocalApp = /^viber:\/\//i.test(href) || st === 'LOCAL_APP';
        const domain = str(m.domain) || extractHost(href) || `${plat.toLowerCase()}.com`;
        if (!plat) continue;
        const badge = st === 'FOUND' ? 'Найден' : st === 'MENTIONED' ? 'Упомянут' : isLocalApp ? 'APP' : 'Открыть';
        const displayVal =
          st === 'FOUND' && note
            ? note.slice(0, 42)
            : shortLinkDisplay(href);
        const tone: FactTone = st === 'FOUND' ? 'emerald' : st === 'MENTIONED' ? 'blue' : isLocalApp ? 'amber' : 'neutral';
        pushUnique(messengerItems, plat, displayVal, tone, {
          href,
          hostname: domain,
          badge,
        });
      }
    }

    if (Array.isArray(d.found_platforms)) {
      for (const p of d.found_platforms) {
        const ps = str(p);
        if (ps) platformSet.add(ps);
      }
    }
    if (Array.isArray(d.profiles)) {
      for (const entry of d.profiles) {
        const po = asObj(entry);
        const ps = str(po.platform);
        const pUrl = safeFactHref(str(po.url));
        const pName = str(po.name ?? po.display_name ?? po.username);
        if (ps) platformSet.add(ps);
        if (pUrl && !isAlreadyOnGraph(pUrl, normalizedConnected)) {
          const host = extractHost(pUrl);
          pushUnique(
            socialItems,
            ps || host || 'Профиль',
            pName ? pName.slice(0, 42) : shortLinkDisplay(pUrl),
            'violet',
            { href: pUrl, hostname: host, badge: 'Профиль' },
          );
        }
      }
    }
    if (Array.isArray(d.discovered_usernames)) {
      for (const u of d.discovered_usernames) {
        const us = str(u).replace(/^@/, '');
        if (us && !isAlreadyOnGraph(us, normalizedConnected)) discoveredUserSet.add(`@${us}`);
      }
    }
    if (Array.isArray(d.discovered_emails)) {
      for (const em of d.discovered_emails) {
        const es = str(em);
        if (es && !isAlreadyOnGraph(es, normalizedConnected)) discoveredEmailSet.add(es);
      }
    }
    if (Array.isArray(d.web_mentions) && d.web_mentions.length > 0) {
      pushUnique(socialItems, 'Веб-упоминания', `найдено ${d.web_mentions.length}`, 'blue');
    }
    const callerHits = Number(d.caller_id_hits_count ?? 0);
    if (Number.isFinite(callerHits) && callerHits > 0) {
      pushUnique(socialItems, 'Caller ID / Отзывы', `найдено ${callerHits}`, 'amber');
    }

    // Telegram public profile/channel metadata
    if (res.provider === 'telegram-public') {
      const tgType = str(d.entity_type);
      if (tgType) pushUnique(socialItems, 'Тип Telegram', tgType, 'blue');
      const subs = Number(d.subscribers ?? d.members_count ?? 0);
      if (Number.isFinite(subs) && subs > 0) pushUnique(socialItems, 'Подписчики', subs.toLocaleString('ru-RU'), 'emerald');
      if (d.verified === true) pushUnique(socialItems, 'Верификация', 'Verified ✓', 'emerald');
      if (d.scam === true) pushUnique(threatItems, 'Telegram SCAM', 'Помечен как SCAM', 'rose');
      if (d.fragment_nft === true) pushUnique(socialItems, 'Fragment TON', 'NFT-юзернейм', 'violet');
    }

    // 8. CRYPTO WALLET & WEB3 (crypto-blockchain, etherscan, crypto-contract, crypto-labels, crypto-aml, ens-resolver)
    const isCryptoData =
      res.provider.startsWith('crypto-') ||
      res.provider === 'etherscan' ||
      res.provider === 'ens-resolver' ||
      Boolean(d.balance_usd !== undefined || d.total_usd !== undefined || d.ens_name || d.is_contract !== undefined);
    if (isCryptoData) {
      const chain = str(d.chain ?? d.network);
      if (chain) pushUnique(cryptoItems, 'Сеть', chain.toUpperCase(), 'blue');
      if (Array.isArray(d.active_chains) && d.active_chains.length > 0) {
        const chs = d.active_chains.map((c) => str(c).toUpperCase()).filter(Boolean);
        if (chs.length > 0) pushUnique(cryptoItems, 'Активные сети', chs.slice(0, 6).join(', '), 'blue');
      }
      const usdVal = Number(d.total_usd ?? d.balance_usd ?? NaN);
      if (Number.isFinite(usdVal) && usdVal > 0) {
        pushUnique(cryptoItems, 'Баланс USD', `$${usdVal.toLocaleString('en-US', { maximumFractionDigits: 2 })}`, 'emerald');
      } else {
        const bal = str(d.balance ?? d.native_balance);
        if (bal && bal !== '0') pushUnique(cryptoItems, 'Баланс', bal.slice(0, 28), 'emerald');
      }
      const txCount = Number(d.tx_count ?? d.transactions_count ?? d.txCount ?? 0);
      if (Number.isFinite(txCount) && txCount > 0) {
        pushUnique(cryptoItems, 'Транзакции', String(txCount), 'neutral');
      }
      const ens = str(d.ens_name ?? d.ens);
      if (ens && !isAlreadyOnGraph(ens, normalizedConnected)) {
        pushUnique(cryptoItems, 'ENS', ens, 'violet');
      }
      if (d.is_contract === true) {
        const cname = str(d.contract_name ?? d.token_name);
        pushUnique(cryptoItems, 'Смарт-контракт', cname || 'Да', 'amber');
      }
      const rawLabels = Array.isArray(d.labels) ? d.labels : d.entity_label ? [d.entity_label] : [];
      for (const l of rawLabels) {
        const ls = typeof l === 'string' ? l.trim() : str(asObj(l).name ?? asObj(l).label);
        if (ls) cryptoLabelSet.add(ls);
      }
      if (d.sanctioned === true || d.ofac_match === true) {
        pushUnique(threatItems, 'Крипто-санкции', 'OFAC / Санкционный адрес', 'rose');
      }
      const amlRisk = str(d.aml_risk ?? d.risk_level);
      if (amlRisk && /high|critical|severe|sanction/i.test(amlRisk)) {
        pushUnique(threatItems, 'AML риск', amlRisk, 'rose');
      }
    }

    // 9. EMAIL INTEL, SMTP, HOLEHE & PGP
    const isEmailData =
      res.provider === 'email-intel' ||
      res.provider === 'holehe' ||
      res.provider === 'pgp-keyserver' ||
      Boolean(d.smtp_status || d.gravatar_found !== undefined || Array.isArray(d.registered_services));
    if (isEmailData) {
      const smtpStatus = str(d.smtp_status);
      if (smtpStatus) {
        const map: Record<string, { text: string; tone: FactTone }> = {
          exists: { text: 'Ящик существует (250 OK)', tone: 'emerald' },
          not_found: { text: 'Ящик не найден (550)', tone: 'rose' },
          catch_all: { text: 'Catch-All домен', tone: 'amber' },
        };
        const mapped = map[smtpStatus.toLowerCase()] ?? { text: smtpStatus, tone: 'neutral' as FactTone };
        pushUnique(emailItems, 'SMTP проверка', mapped.text, mapped.tone);
      }
      if (d.smtp_starttls === true) pushUnique(emailItems, 'STARTTLS', 'Поддерживается', 'emerald');
      if (d.disposable === true) pushUnique(emailItems, 'Тип почты', 'Одноразовый домен', 'rose');
      if (d.gravatar_found === true) {
        const gUrl = safeFactHref(str(d.gravatar_url));
        pushUnique(
          emailItems,
          'Gravatar',
          gUrl ? shortLinkDisplay(gUrl) : 'Профиль найден',
          'blue',
          gUrl ? { href: gUrl, hostname: 'gravatar.com', badge: 'Профиль' } : undefined,
        );
      }
      const holeheList = Array.isArray(d.registered_services)
        ? d.registered_services
        : Array.isArray(d.services)
          ? d.services
          : [];
      for (const s of holeheList) {
        const ss = typeof s === 'string' ? s.trim() : str(asObj(s).name ?? asObj(s).domain);
        if (ss) registeredServiceSet.add(ss);
      }
      if (Array.isArray(d.pgp_keys) && d.pgp_keys.length > 0) {
        pushUnique(emailItems, 'PGP ключи', `найдено ${d.pgp_keys.length}`, 'violet');
      }
    }

    // 10. CORPORATE, PERSON, SANCTIONS & ASN (gleif, sec-edgar, opensanctions, person-public-intel, bgpview)
    const isCorpData =
      res.provider === 'gleif-company' ||
      res.provider === 'sec-edgar' ||
      res.provider === 'opensanctions-corp' ||
      res.provider === 'person-public-intel' ||
      res.provider === 'bgpview-peeringdb' ||
      res.provider === 'bgp-asn';
    if (isCorpData) {
      const legalName = str(d.legal_name ?? d.company_name);
      if (legalName && !isAlreadyOnGraph(legalName, normalizedConnected)) {
        pushUnique(corpItems, 'Юр. название', legalName.slice(0, 64), 'blue');
      }
      const lei = str(d.lei);
      if (lei) pushUnique(corpItems, 'LEI', lei, 'emerald');
      const jurisdiction = str(d.jurisdiction);
      if (jurisdiction) pushUnique(corpItems, 'Юрисдикция', jurisdiction, 'neutral');
      const entityStatus = str(d.entity_status ?? d.registration_status);
      if (entityStatus) {
        pushUnique(corpItems, 'Статус', entityStatus, /active|issued/i.test(entityStatus) ? 'emerald' : 'amber');
      }
      const cik = str(d.cik);
      if (cik) pushUnique(corpItems, 'SEC CIK', cik, 'blue');
      const sic = str(d.sic_description);
      if (sic) pushUnique(corpItems, 'Отрасль (SIC)', sic.slice(0, 56), 'neutral');
      const translit = str(d.transliterated_name);
      if (translit) pushUnique(corpItems, 'Транслитерация', translit, 'blue');
      if (Array.isArray(d.orcid_profiles) && d.orcid_profiles.length > 0) {
        pushUnique(corpItems, 'ORCID', `найдено ${d.orcid_profiles.length}`, 'emerald');
      }
      const sanctionsCnt = Number(d.sanctions_count ?? (Array.isArray(d.sanctions_matches) ? d.sanctions_matches.length : 0));
      if (Number.isFinite(sanctionsCnt) && sanctionsCnt > 0) {
        pushUnique(threatItems, 'Санкции (OpenSanctions)', `${sanctionsCnt} совпадений`, 'rose');
      }
      const prefixesCnt = Number(d.announced_prefixes_count ?? (Array.isArray(d.prefixes) ? d.prefixes.length : 0));
      if (Number.isFinite(prefixesCnt) && prefixesCnt > 0) {
        pushUnique(corpItems, 'BGP префиксы', String(prefixesCnt), 'blue');
      }
      const ixCnt = Number(d.ix_count ?? 0);
      if (Number.isFinite(ixCnt) && ixCnt > 0) {
        pushUnique(corpItems, 'Точки обмена (IX)', String(ixCnt), 'neutral');
      }
    }
  }

  // Emit deduplicated HTTP status (preferring rich "200 · Page Title" over bare "HTTP 200")
  if (bestHttpStatus) {
    stackItems.unshift({
      label: 'HTTP',
      value: bestHttpTitle ? `${bestHttpStatus} · ${bestHttpTitle.slice(0, 48)}` : `HTTP ${bestHttpStatus}`,
      tone: bestHttpStatus.startsWith('2') ? 'emerald' : 'amber',
    });
  }

  // Emit merged array facts (deduplicated across all providers)
  if (techSet.size > 0) {
    pushUnique(stackItems, 'Технологии', Array.from(techSet).slice(0, 8).join(', '), 'violet');
  }
  if (trackerSet.size > 0) {
    pushUnique(stackItems, 'Трекеры', Array.from(trackerSet).slice(0, 5).join(', '), 'amber');
  }
  if (missingSecSet.size > 0) {
    pushUnique(stackItems, 'Нет заголовков', Array.from(missingSecSet).slice(0, 4).join(', '), 'amber');
  }
  if (sanSet.size > 0) {
    pushUnique(sslItems, 'SAN', Array.from(sanSet).slice(0, 5).join(', '), 'blue');
  }
  if (flagSet.size > 0) {
    const flags = Array.from(flagSet);
    pushUnique(dnsItems, 'Тип сети', flags.join(' · '), flags.includes('Tor') ? 'rose' : 'amber');
  }
  if (nsSet.size > 0) {
    pushUnique(dnsItems, 'NS', Array.from(nsSet).slice(0, 4).join(', '), 'neutral');
  }
  if (mxSet.size > 0) {
    pushUnique(dnsItems, 'MX', Array.from(mxSet).slice(0, 3).join(', '), 'neutral');
  }
  if (vulnSet.size > 0) {
    pushUnique(threatItems, 'CVE / Уязвимости', Array.from(vulnSet).slice(0, 6).join(', '), 'rose');
  }
  if (endpointSet.size > 0) {
    pushUnique(archiveItems, 'JS-эндпоинты', Array.from(endpointSet).slice(0, 4).join(', '), 'violet');
  }
  if (platformSet.size > 0) {
    pushUnique(socialItems, 'Площадки', Array.from(platformSet).slice(0, 8).join(', '), 'violet');
  }
  if (discoveredUserSet.size > 0) {
    pushUnique(socialItems, 'Связанные ники', Array.from(discoveredUserSet).slice(0, 5).join(', '), 'blue');
  }
  if (discoveredEmailSet.size > 0) {
    pushUnique(socialItems, 'Связанные email', Array.from(discoveredEmailSet).slice(0, 4).join(', '), 'emerald');
  }
  if (registeredServiceSet.size > 0) {
    pushUnique(emailItems, 'Сервисы (регистрации)', Array.from(registeredServiceSet).slice(0, 8).join(', '), 'violet');
  }
  if (cryptoLabelSet.size > 0) {
    pushUnique(cryptoItems, 'Метки / Биржи', Array.from(cryptoLabelSet).slice(0, 5).join(', '), 'amber');
  }

  const blocks: ExtractedFactBlock[] = [];

  if (portsByNum.size > 0 || cpeSet.size > 0) {
    const portItems: FactItem[] = [];
    if (portsByNum.size > 0) {
      const sortedPorts = Array.from(portsByNum.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([num, svc]) => `${num}/${svc}`);
      const capped = sortedPorts.length > 20 ? `${sortedPorts.slice(0, 20).join(' · ')} +${sortedPorts.length - 20}` : sortedPorts.join(' · ');
      pushUnique(portItems, 'Открытые порты', capped, 'amber');
    }
    if (cpeSet.size > 0) {
      pushUnique(portItems, 'ПО и ОС', Array.from(cpeSet).slice(0, 6).join(', '), 'blue');
    }
    blocks.push({
      categoryKey: 'ports',
      title: 'Порты и сервисы',
      category: 'INFO · Порты',
      relation: 'open_ports',
      color: '#f59e0b',
      items: portItems,
    });
  }

  if (stackItems.length > 0) {
    blocks.push({
      categoryKey: 'stack',
      title: 'Стек и заголовки',
      category: 'INFO · Стек',
      relation: 'tech_stack',
      color: '#8b5cf6',
      items: stackItems.slice(0, 6),
    });
  }

  if (sslItems.length > 0) {
    blocks.push({
      categoryKey: 'ssl',
      title: 'SSL / TLS сертификат',
      category: 'INFO · SSL',
      relation: 'tls_cert',
      color: '#10b981',
      items: sslItems.slice(0, 5),
    });
  }

  if (dnsItems.length > 0) {
    blocks.push({
      categoryKey: 'dns',
      title: 'Сеть и DNS',
      category: 'INFO · Сеть',
      relation: 'network_info',
      color: '#38bdf8',
      items: dnsItems.slice(0, 6),
    });
  }

  if (threatItems.length > 0) {
    blocks.push({
      categoryKey: 'threats',
      title: 'Угрозы и репутация',
      category: 'INFO · Угрозы',
      relation: 'reputation',
      color: '#f43f5e',
      items: threatItems.slice(0, 5),
    });
  }

  if (phoneItems.length > 0) {
    blocks.push({
      categoryKey: 'phone',
      title: 'Телеком и номер',
      category: 'INFO · Телефон',
      relation: 'telecom_info',
      color: '#38bdf8',
      items: phoneItems.slice(0, 6),
    });
  }

  if (messengerItems.length > 0) {
    blocks.push({
      categoryKey: 'messengers',
      title: 'Мессенджеры',
      category: 'INFO · Мессенджеры',
      relation: 'messengers',
      color: '#a78bfa',
      items: messengerItems.slice(0, 6),
    });
  }

  if (socialItems.length > 0) {
    blocks.push({
      categoryKey: 'socials',
      title: 'Соцсети и упоминания',
      category: 'INFO · Соцсети',
      relation: 'social_footprint',
      color: '#8b5cf6',
      items: socialItems.slice(0, 5),
    });
  }

  if (cryptoItems.length > 0) {
    blocks.push({
      categoryKey: 'crypto',
      title: 'Крипто и Web3',
      category: 'INFO · Крипто',
      relation: 'crypto_intel',
      color: '#10b981',
      items: cryptoItems.slice(0, 6),
    });
  }

  if (emailItems.length > 0) {
    blocks.push({
      categoryKey: 'email',
      title: 'Почта и сервисы',
      category: 'INFO · Почта',
      relation: 'email_intel',
      color: '#60a5fa',
      items: emailItems.slice(0, 6),
    });
  }

  if (corpItems.length > 0) {
    blocks.push({
      categoryKey: 'corp',
      title: 'Досье и реестры',
      category: 'INFO · Досье',
      relation: 'entity_profile',
      color: '#fbbf24',
      items: corpItems.slice(0, 6),
    });
  }

  if (archiveItems.length > 0) {
    blocks.push({
      categoryKey: 'archive',
      title: 'Архив и эндпоинты',
      category: 'INFO · Архив',
      relation: 'web_archive',
      color: '#6c8cd5',
      items: archiveItems.slice(0, 4),
    });
  }

  return blocks;
}
