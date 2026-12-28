import {
  BaseProvider,
  type ProviderMetadata,
  type ProviderRunContext,
  type ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind, type RelatedEntity, type RiskSignal } from '@osint/types';

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const HOSTNAME_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * Normalize a domain input by stripping protocol, path, port, leading wildcards, and lowercasing.
 */
export function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^\*\./, '')
    .replace(/\.+$/, '');
}

/**
 * Validate whether a candidate hostname is a valid domain/subdomain belonging to the target domain.
 */
export function isValidSubdomainOf(candidate: string, domain: string): boolean {
  const norm = normalizeDomain(candidate);
  const root = normalizeDomain(domain);
  if (!norm || !root || norm.length > 253) return false;
  if (!HOSTNAME_REGEX.test(norm)) return false;
  return norm === root || norm.endsWith(`.${root}`);
}

/**
 * Parse HackerTarget `/hostsearch/?q=` CSV-like response (`hostname,ip` per line).
 */
export function parseHackerTargetHostsearch(
  text: string,
  domain: string,
): { subdomains: string[]; ips: string[] } {
  const subs = new Set<string>();
  const ips = new Set<string>();
  if (!text || /error check your search|api count exceeded|no dns a records/i.test(text)) {
    return { subdomains: [], ips: [] };
  }

  const rootDomain = normalizeDomain(domain);
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.includes(',')) continue;
    const [hostPart, ipPart] = line.split(',', 2);
    const host = normalizeDomain(hostPart ?? '');
    const ip = (ipPart ?? '').trim();
    const isSub = isValidSubdomainOf(host, rootDomain);
    const isTarget = host === rootDomain || isSub;
    if (isSub) {
      subs.add(host);
    }
    if (isTarget && IPV4_REGEX.test(ip)) {
      ips.add(ip);
    }
  }

  return { subdomains: Array.from(subs), ips: Array.from(ips) };
}

/**
 * Parse AlienVault OTX `/indicators/domain/{domain}/passive_dns` response.
 */
export function parseOtxPassiveDns(
  payload: unknown,
  domain: string,
): { subdomains: string[]; ips: string[] } {
  const subs = new Set<string>();
  const ips = new Set<string>();
  if (!payload || typeof payload !== 'object') {
    return { subdomains: [], ips: [] };
  }
  const records = (payload as { passive_dns?: unknown }).passive_dns;
  if (!Array.isArray(records)) {
    return { subdomains: [], ips: [] };
  }

  const rootDomain = normalizeDomain(domain);
  for (const item of records) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const host = typeof rec.hostname === 'string' ? normalizeDomain(rec.hostname) : '';
    const isSub = host ? isValidSubdomainOf(host, rootDomain) : false;
    const isTarget = !host || host === rootDomain || isSub;
    if (isSub) {
      subs.add(host);
    }
    if (isTarget && typeof rec.address === 'string') {
      const addr = rec.address.trim();
      if (IPV4_REGEX.test(addr)) {
        ips.add(addr);
      }
    }
  }

  return { subdomains: Array.from(subs), ips: Array.from(ips) };
}

export class PassiveSubdomainsProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'passive-subdomains',
    displayName: 'Passive Subdomain & DNS Aggregator',
    description:
      'Aggregate passive subdomains and historical DNS IPs in parallel from AnubisDB, HackerTarget, and AlienVault OTX',
    supports: [EntityKind.DOMAIN],
    requiresApiKey: false,
    freeTier: 'Public AnubisDB, HackerTarget & AlienVault OTX APIs (no API key)',
    homepage: 'https://otx.alienvault.com',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const domain = normalizeDomain(ctx.value);
    if (!domain || !HOSTNAME_REGEX.test(domain)) {
      return { data: null };
    }

    const encoded = encodeURIComponent(domain);
    const headers = { 'User-Agent': '0xDash-OSINT/1.0' };

    const [anubisRes, htRes, otxRes] = await Promise.allSettled([
      fetch(`https://anubisdb.com/anubis/subdomains/${encoded}`, {
        signal: AbortSignal.timeout(10_000),
        headers: { ...headers, Accept: 'application/json' },
      }).then(async (res) => {
        if (!res.ok) return [] as string[];
        const arr = (await res.json()) as unknown;
        if (!Array.isArray(arr)) return [] as string[];
        return arr
          .map((item) => normalizeDomain(String(item)))
          .filter((h) => isValidSubdomainOf(h, domain));
      }),

      fetch(`https://api.hackertarget.com/hostsearch/?q=${encoded}`, {
        signal: AbortSignal.timeout(10_000),
        headers,
      }).then(async (res) => {
        if (!res.ok) return { subdomains: [] as string[], ips: [] as string[] };
        const text = await res.text();
        return parseHackerTargetHostsearch(text, domain);
      }),

      fetch(`https://otx.alienvault.com/api/v1/indicators/domain/${encoded}/passive_dns`, {
        signal: AbortSignal.timeout(12_000),
        headers: { ...headers, Accept: 'application/json' },
      }).then(async (res) => {
        if (!res.ok) return { subdomains: [] as string[], ips: [] as string[] };
        const json = (await res.json()) as unknown;
        return parseOtxPassiveDns(json, domain);
      }),
    ]);

    const anubisSubs = anubisRes.status === 'fulfilled' ? Array.from(new Set(anubisRes.value)) : [];
    const htParsed =
      htRes.status === 'fulfilled' ? htRes.value : { subdomains: [] as string[], ips: [] as string[] };
    const otxParsed =
      otxRes.status === 'fulfilled' ? otxRes.value : { subdomains: [] as string[], ips: [] as string[] };

    const allSubdomains = Array.from(
      new Set([...anubisSubs, ...htParsed.subdomains, ...otxParsed.subdomains]),
    ).sort();
    const allIps = Array.from(new Set([...htParsed.ips, ...otxParsed.ips]));

    const relatedEntities: RelatedEntity[] = [];
    for (const sub of allSubdomains.filter((s) => s !== domain).slice(0, 10)) {
      relatedEntities.push({
        kind: EntityKind.DOMAIN,
        value: sub,
        relation: 'passive_subdomain',
        confidence: 0.85,
      });
    }
    for (const ip of allIps.slice(0, 10)) {
      relatedEntities.push({
        kind: EntityKind.IP,
        value: ip,
        relation: 'passive_dns_ip',
        confidence: 0.8,
      });
    }

    const riskSignals: RiskSignal[] =
      allSubdomains.length > 0
        ? [
            {
              type: 'passive_subdomains_discovered',
              severity: 'INFO',
              score: 1,
              description: `Discovered ${allSubdomains.length} unique subdomain(s) and ${allIps.length} passive DNS IP(s) across AnubisDB (${anubisSubs.length}), HackerTarget (${htParsed.subdomains.length}), and OTX (${otxParsed.subdomains.length})`,
            },
          ]
        : [];

    return {
      data: {
        domain,
        total_subdomains: allSubdomains.length,
        total_passive_ips: allIps.length,
        source_counts: {
          anubisdb: anubisSubs.length,
          hackertarget: htParsed.subdomains.length,
          alienvault_otx: otxParsed.subdomains.length,
        },
        subdomains: allSubdomains.slice(0, 40),
        passive_ips: allIps.slice(0, 20),
      },
      relatedEntities,
      riskSignals,
    };
  }
}
