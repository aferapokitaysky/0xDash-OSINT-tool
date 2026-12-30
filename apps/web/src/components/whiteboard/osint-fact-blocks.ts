import type { GraphNode } from '@/lib/api';

export type FactTone = 'neutral' | 'emerald' | 'amber' | 'rose' | 'blue' | 'violet';

export interface FactItem {
  label: string;
  value: string;
  tone?: FactTone;
}

export interface ExtractedFactBlock {
  categoryKey: 'ports' | 'stack' | 'ssl' | 'dns' | 'threats' | 'archive';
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
  // cpe:/a:openbsd:openssh:9.6p1 -> OpenSSH 9.6p1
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

function isAlreadyOnGraph(val: string, connectedValues: Set<string>): boolean {
  const norm = val.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!norm) return true;
  if (connectedValues.has(norm)) return true;
  return false;
}

function pushUnique(items: FactItem[], label: string, value: string, tone: FactTone = 'neutral') {
  const cleanVal = value.trim();
  if (!cleanVal) return;
  if (items.some((i) => i.label === label && i.value.toLowerCase() === cleanVal.toLowerCase())) return;
  items.push({ label, value: cleanVal, tone });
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

  const portsSet = new Set<string>();
  const cpeSet = new Set<string>();
  const stackItems: FactItem[] = [];
  const sslItems: FactItem[] = [];
  const dnsItems: FactItem[] = [];
  const threatItems: FactItem[] = [];
  const archiveItems: FactItem[] = [];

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
      if (typeof p === 'number' && Number.isFinite(p)) {
        const svc = PORT_SERVICE_NAMES[p];
        portsSet.add(svc ? `${p}/${svc}` : `${p}/TCP`);
      } else if (p && typeof p === 'object') {
        const po = p as Record<string, unknown>;
        const num = Number(po.port);
        if (Number.isFinite(num)) {
          const svc = str(po.service ?? po.banner) || PORT_SERVICE_NAMES[num] || 'TCP';
          portsSet.add(`${num}/${svc.slice(0, 18)}`);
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
    const poweredBy = str(d.powered_by ?? asObj(d.headers)['x-powered-by']);
    if (poweredBy) pushUnique(stackItems, 'Платформа', poweredBy, 'neutral');
    const httpStatus = str(d.status_code ?? d.http_status);
    if (httpStatus) {
      const title = str(d.page_title ?? d.title);
      pushUnique(
        stackItems,
        'HTTP',
        title ? `${httpStatus} · ${title.slice(0, 48)}` : `HTTP ${httpStatus}`,
        httpStatus.startsWith('2') ? 'emerald' : 'amber',
      );
    }
    const techs = Array.isArray(d.technologies)
      ? d.technologies
      : Array.isArray(d.detected_technologies)
        ? d.detected_technologies
        : [];
    const techNames = techs
      .map((t) => (typeof t === 'string' ? t : str(asObj(t).name)))
      .filter(Boolean);
    if (techNames.length > 0) {
      pushUnique(stackItems, 'Технологии', Array.from(new Set(techNames)).slice(0, 8).join(', '), 'violet');
    }
    const trackers = Array.isArray(d.trackers) ? d.trackers : [];
    const trackerNames = trackers
      .map((t) => (typeof t === 'string' ? t : str(asObj(t).id ?? asObj(t).value ?? asObj(t).name)))
      .filter(Boolean);
    if (trackerNames.length > 0) {
      pushUnique(stackItems, 'Трекеры', Array.from(new Set(trackerNames)).slice(0, 5).join(', '), 'amber');
    }
    const missingSec = Array.isArray(d.missing_security_headers) ? d.missing_security_headers : [];
    if (missingSec.length > 0) {
      pushUnique(stackItems, 'Нет заголовков', missingSec.slice(0, 4).join(', '), 'amber');
    }

    // 3. SSL / TLS
    const issuer = str(d.issuer ?? asObj(d.issuer).O ?? asObj(d.issuer).CN);
    if (issuer && !isAlreadyOnGraph(issuer, connectedValues)) {
      pushUnique(sslItems, 'Издатель', issuer.slice(0, 60), 'emerald');
    }
    const subjectCn = str(d.subject_cn ?? d.common_name ?? asObj(d.subject).CN);
    if (subjectCn && !isAlreadyOnGraph(subjectCn, connectedValues)) {
      pushUnique(sslItems, 'CN', subjectCn, 'blue');
    }
    const validTo = str(d.valid_to ?? d.not_after ?? d.expires_at);
    if (validTo) pushUnique(sslItems, 'Действует до', validTo.slice(0, 16), 'neutral');
    const sans = Array.isArray(d.sans) ? d.sans : Array.isArray(d.alt_names) ? d.alt_names : [];
    const unseenSans = sans
      .map((s) => str(s))
      .filter((s) => s && !isAlreadyOnGraph(s, connectedValues));
    if (unseenSans.length > 0) {
      pushUnique(sslItems, 'SAN', Array.from(new Set(unseenSans)).slice(0, 5).join(', '), 'blue');
    }

    // 4. DNS, NETWORK & GEO (strictly skipping values already linked on the graph!)
    const prefix = str(d.announced_prefix ?? d.cidr ?? d.prefix);
    if (prefix && !isAlreadyOnGraph(prefix, connectedValues)) {
      pushUnique(dnsItems, 'Подсеть', prefix, 'blue');
    }
    const country = str(d.country ?? d.country_name);
    const city = str(d.city);
    if (country || city) {
      pushUnique(dnsItems, 'Локация', [city, country].filter(Boolean).join(', '), 'neutral');
    }
    const isp = str(d.isp ?? d.org ?? d.holder);
    if (isp && !isAlreadyOnGraph(isp, connectedValues)) {
      pushUnique(dnsItems, 'Провайдер', isp.slice(0, 56), 'neutral');
    }
    const flags: string[] = [];
    if (d.is_vpn === true || d.vpn === true) flags.push('VPN');
    if (d.is_proxy === true || d.proxy === true) flags.push('Proxy');
    if (d.is_tor === true || d.tor === true) flags.push('Tor');
    if (d.is_hosting === true || d.hosting === true || d.is_datacenter === true) flags.push('Hosting/VPS');
    if (flags.length > 0) {
      pushUnique(dnsItems, 'Тип сети', flags.join(' · '), flags.includes('Tor') ? 'rose' : 'amber');
    }
    const nsRecords = Array.isArray(d.ns ?? d.ns_records) ? (d.ns ?? d.ns_records) as unknown[] : [];
    const cleanNs = nsRecords.map(str).filter((v) => v && !isAlreadyOnGraph(v, connectedValues));
    if (cleanNs.length > 0) pushUnique(dnsItems, 'NS', Array.from(new Set(cleanNs)).slice(0, 4).join(', '), 'neutral');
    const mxRecords = Array.isArray(d.mx ?? d.mx_records) ? (d.mx ?? d.mx_records) as unknown[] : [];
    const cleanMx = mxRecords.map((m) => (typeof m === 'string' ? m : str(asObj(m).exchange ?? asObj(m).host))).filter((v) => v && !isAlreadyOnGraph(v, connectedValues));
    if (cleanMx.length > 0) pushUnique(dnsItems, 'MX', Array.from(new Set(cleanMx)).slice(0, 3).join(', '), 'neutral');
    const spf = str(d.spf);
    if (spf) pushUnique(dnsItems, 'SPF', spf.slice(0, 56), 'emerald');
    const dmarc = str(d.dmarc);
    if (dmarc) pushUnique(dnsItems, 'DMARC', dmarc.slice(0, 56), 'emerald');

    // 5. THREATS, CVEs & REPUTATION
    const vulns = Array.isArray(d.vulns) ? d.vulns : Array.isArray(d.cves) ? d.cves : [];
    const vulnList = vulns.map((v) => (typeof v === 'string' ? v : str(asObj(v).id ?? asObj(v).cve))).filter(Boolean);
    if (vulnList.length > 0) {
      pushUnique(threatItems, 'CVE / Уязвимости', Array.from(new Set(vulnList)).slice(0, 6).join(', '), 'rose');
    }
    if (typeof d.blacklisted_count === 'number') {
      const checked = Number(d.checked_lists ?? 8);
      pushUnique(
        threatItems,
        'DNSBL / RBL',
        d.blacklisted_count > 0 ? `В ${d.blacklisted_count} из ${checked} списков` : `Чисто (0/${checked})`,
        d.blacklisted_count > 0 ? 'rose' : 'emerald',
      );
    }
    if (Array.isArray(d.breaches) && d.breaches.length > 0) {
      const bNames = d.breaches.map((b) => (typeof b === 'string' ? b : str(asObj(b).name ?? asObj(b).title))).filter(Boolean);
      pushUnique(threatItems, 'Утечки', `${d.breaches.length} баз: ${bNames.slice(0, 4).join(', ')}`, 'rose');
    }
    if (typeof d.stealer_logs_count === 'number' && d.stealer_logs_count > 0) {
      pushUnique(threatItems, 'Стиллеры', `${d.stealer_logs_count} лог(ов)`, 'rose');
    }

    // 6. ARCHIVE & ENDPOINTS
    const wbSnapshots = Number(d.total_snapshots ?? d.snapshots_count ?? d.snapshot_count ?? 0);
    if (Number.isFinite(wbSnapshots) && wbSnapshots > 0) {
      pushUnique(archiveItems, 'Wayback снимки', String(wbSnapshots), 'blue');
    }
    const jsEndpoints = Array.isArray(d.endpoints ?? d.api_endpoints) ? (d.endpoints ?? d.api_endpoints) as unknown[] : [];
    const cleanEndpoints = jsEndpoints.map(str).filter(Boolean);
    if (cleanEndpoints.length > 0) {
      pushUnique(archiveItems, 'JS-эндпоинты', cleanEndpoints.slice(0, 4).join(', '), 'violet');
    }
    const subCount = Number(d.subdomains_count ?? (Array.isArray(d.subdomains) ? d.subdomains.length : 0));
    if (Number.isFinite(subCount) && subCount > 0) {
      pushUnique(archiveItems, 'Поддомены', `найдено ${subCount}`, 'blue');
    }
  }

  const blocks: ExtractedFactBlock[] = [];

  if (portsSet.size > 0 || cpeSet.size > 0) {
    const portItems: FactItem[] = [];
    if (portsSet.size > 0) {
      pushUnique(portItems, 'Открытые порты', Array.from(portsSet).join(' · '), 'amber');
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
