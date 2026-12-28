import * as dns from 'node:dns/promises';
import {
  BaseProvider,
  type ProviderMetadata,
  type ProviderRunContext,
  type ProviderRunResult,
} from '@osint/plugin-sdk';
import { isIP } from 'node:net';
import { EntityKind, type RelatedEntity, type RiskSignal } from '@osint/types';

function isPrivateOrReservedIp(rawIp: string): boolean {
  const lower = rawIp.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('ff')) {
    return true;
  }
  const v4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  const p = v4.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return false;
  return (
    p[0] === 0 || p[0] === 10 || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    p[0] === 127 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 0 && p[2] === 0) || (p[0] === 192 && p[1] === 168) ||
    (p[0] === 198 && (p[1] === 18 || p[1] === 19)) || p[0] >= 224
  );
}

export interface CisaKevEntry {
  cveID: string;
  vendorProject?: string;
  product?: string;
  vulnerabilityName?: string;
  dateAdded?: string;
  dueDate?: string;
  knownRansomwareCampaignUse?: string;
}

export interface NvdCveEnrichment {
  cveId: string;
  cvssScore: number | null;
  cvssSeverity: string | null;
  cvssVector: string | null;
  description: string | null;
  inCisaKev: boolean;
  kevDetails?: CisaKevEntry;
}

const KEV_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
let kevCache: { fetchedAt: number; map: Map<string, CisaKevEntry> } | null = null;

/**
 * Parse CISA Known Exploited Vulnerabilities JSON feed into a Map keyed by uppercase CVE ID.
 */
export function parseCisaKevCatalog(payload: unknown): Map<string, CisaKevEntry> {
  const map = new Map<string, CisaKevEntry>();
  if (!payload || typeof payload !== 'object') return map;
  const vulns = (payload as { vulnerabilities?: unknown }).vulnerabilities;
  if (!Array.isArray(vulns)) return map;

  for (const item of vulns) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const cveID = typeof rec.cveID === 'string' ? rec.cveID.trim().toUpperCase() : '';
    if (!cveID) continue;
    map.set(cveID, {
      cveID,
      vendorProject: typeof rec.vendorProject === 'string' ? rec.vendorProject : undefined,
      product: typeof rec.product === 'string' ? rec.product : undefined,
      vulnerabilityName: typeof rec.vulnerabilityName === 'string' ? rec.vulnerabilityName : undefined,
      dateAdded: typeof rec.dateAdded === 'string' ? rec.dateAdded : undefined,
      dueDate: typeof rec.dueDate === 'string' ? rec.dueDate : undefined,
      knownRansomwareCampaignUse:
        typeof rec.knownRansomwareCampaignUse === 'string' ? rec.knownRansomwareCampaignUse : undefined,
    });
  }
  return map;
}

/**
 * Extract CVSS v3.1 (fallback v3.0 / v2) baseScore, severity, vector, and English description from an NVD API v2 response.
 */
export function extractNvdCvss(payload: unknown): {
  cvssScore: number | null;
  cvssSeverity: string | null;
  cvssVector: string | null;
  description: string | null;
} {
  const empty = { cvssScore: null, cvssSeverity: null, cvssVector: null, description: null };
  if (!payload || typeof payload !== 'object') return empty;
  const vulns = (payload as { vulnerabilities?: unknown }).vulnerabilities;
  if (!Array.isArray(vulns) || vulns.length === 0) return empty;
  const cve = (vulns[0] as Record<string, unknown>)?.cve as Record<string, unknown> | undefined;
  if (!cve || typeof cve !== 'object') return empty;

  let description: string | null = null;
  if (Array.isArray(cve.descriptions)) {
    const en = cve.descriptions.find(
      (d) => d && typeof d === 'object' && (d as Record<string, unknown>).lang === 'en',
    ) as Record<string, unknown> | undefined;
    if (typeof en?.value === 'string') {
      description = en.value.slice(0, 400);
    }
  }

  const metrics = cve.metrics as Record<string, unknown> | undefined;
  let cvssScore: number | null = null;
  let cvssSeverity: string | null = null;
  let cvssVector: string | null = null;

  if (metrics && typeof metrics === 'object') {
    const v31 = Array.isArray(metrics.cvssMetricV31) ? metrics.cvssMetricV31[0] : undefined;
    const v30 = Array.isArray(metrics.cvssMetricV30) ? metrics.cvssMetricV30[0] : undefined;
    const v2 = Array.isArray(metrics.cvssMetricV2) ? metrics.cvssMetricV2[0] : undefined;
    const chosen = (v31 ?? v30 ?? v2) as Record<string, unknown> | undefined;
    const cvssData = chosen?.cvssData as Record<string, unknown> | undefined;
    if (cvssData && typeof cvssData === 'object') {
      if (typeof cvssData.baseScore === 'number') cvssScore = cvssData.baseScore;
      if (typeof cvssData.baseSeverity === 'string') cvssSeverity = cvssData.baseSeverity;
      if (typeof cvssData.vectorString === 'string') cvssVector = cvssData.vectorString;
    }
    if (!cvssSeverity && typeof chosen?.baseSeverity === 'string') {
      cvssSeverity = chosen.baseSeverity;
    }
  }

  return { cvssScore, cvssSeverity, cvssVector, description };
}

async function getCisaKevMap(): Promise<Map<string, CisaKevEntry>> {
  const now = Date.now();
  if (kevCache && now - kevCache.fetchedAt < KEV_CACHE_TTL_MS) {
    return kevCache.map;
  }

  const res = await fetch(
    'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',
    {
      signal: AbortSignal.timeout(15_000),
      headers: {
        Accept: 'application/json',
        'User-Agent': '0xDash-OSINT/1.0',
      },
    },
  );
  if (!res.ok) {
    return kevCache?.map ?? new Map<string, CisaKevEntry>();
  }
  const payload = (await res.json()) as unknown;
  const map = parseCisaKevCatalog(payload);
  kevCache = { fetchedAt: now, map };
  return map;
}

export class NvdCisaKevProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'nvd-cisa-kev',
    displayName: 'NVD CVSS & CISA KEV Exploit Intel',
    description:
      'Fetch exposed CVEs via Shodan InternetDB, cross-reference against the CISA Known Exploited Vulnerabilities (KEV) catalog, and enrich with NVD CVSS v3.1 scores',
    supports: [EntityKind.IP, EntityKind.DOMAIN],
    requiresApiKey: false,
    freeTier: 'Public Shodan InternetDB, CISA KEV & NVD API v2 (no API key)',
    homepage: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const rawValue = ctx.value.trim();
    let targetIp = rawValue;
    let resolvedFrom: string | undefined;

    if (ctx.entityKind === EntityKind.DOMAIN) {
      const domain = rawValue.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').split(':')[0].toLowerCase();
      if (!domain || !domain.includes('.') || domain === 'localhost' || domain.endsWith('.local') || domain.endsWith('.internal')) {
        throw new Error('Private or internal hostnames are blocked');
      }
      try {
        const ips = await dns.resolve4(domain);
        if (!ips || ips.length === 0) return { data: null };
        if (ips.some((ip) => isPrivateOrReservedIp(ip))) {
          throw new Error('Hostname resolves to a private or reserved IP');
        }
        targetIp = ips[0];
        resolvedFrom = domain;
      } catch (err) {
        if (err instanceof Error && err.message.includes('private or reserved')) throw err;
        return { data: null };
      }
    } else if (!isIP(targetIp) || isPrivateOrReservedIp(targetIp)) {
      throw new Error('Private or invalid IP addresses are blocked');
    }

    const idbRes = await fetch(`https://internetdb.shodan.io/${encodeURIComponent(targetIp)}`, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        Accept: 'application/json',
        'User-Agent': '0xDash-OSINT/1.0',
      },
    });

    if (idbRes.status === 404) {
      return {
        data: {
          ip: targetIp,
          resolved_from: resolvedFrom,
          cves_count: 0,
          kev_count: 0,
          cves: [],
          kev_matches: [],
          note: 'No exposed services or CVEs found in Shodan InternetDB',
        },
      };
    }

    if (!idbRes.ok) {
      throw new Error(`Shodan InternetDB returned HTTP ${idbRes.status}`);
    }

    const idb = (await idbRes.json()) as Record<string, unknown>;
    const rawVulns = Array.isArray(idb.vulns)
      ? idb.vulns.map((v) => String(v).trim().toUpperCase()).filter((v) => /^CVE-\d{4}-\d+$/i.test(v))
      : [];
    const uniqueCves = Array.from(new Set(rawVulns));

    const kevMap = await getCisaKevMap().catch(() => new Map<string, CisaKevEntry>());
    const kevMatches: CisaKevEntry[] = [];
    const nonKevCves: string[] = [];

    for (const cve of uniqueCves) {
      const kev = kevMap.get(cve);
      if (kev) {
        kevMatches.push(kev);
      } else {
        nonKevCves.push(cve);
      }
    }

    // Prioritize KEV CVEs first, then up to 5 total for NVD enrichment
    const cvesToEnrich = [
      ...kevMatches.map((k) => k.cveID),
      ...nonKevCves,
    ].slice(0, 5);

    const nvdSettled = await Promise.allSettled(
      cvesToEnrich.map(async (cveId): Promise<NvdCveEnrichment> => {
        const kevDetails = kevMap.get(cveId);
        try {
          const res = await fetch(
            `https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${encodeURIComponent(cveId)}`,
            {
              signal: AbortSignal.timeout(10_000),
              headers: {
                Accept: 'application/json',
                'User-Agent': '0xDash-OSINT/1.0',
              },
            },
          );
          if (!res.ok) {
            return {
              cveId,
              cvssScore: null,
              cvssSeverity: null,
              cvssVector: null,
              description: null,
              inCisaKev: Boolean(kevDetails),
              kevDetails,
            };
          }
          const payload = (await res.json()) as unknown;
          const parsed = extractNvdCvss(payload);
          return {
            cveId,
            ...parsed,
            inCisaKev: Boolean(kevDetails),
            kevDetails,
          };
        } catch {
          return {
            cveId,
            cvssScore: null,
            cvssSeverity: null,
            cvssVector: null,
            description: null,
            inCisaKev: Boolean(kevDetails),
            kevDetails,
          };
        }
      }),
    );

    const enrichedCves: NvdCveEnrichment[] = nvdSettled
      .filter((r): r is PromiseFulfilledResult<NvdCveEnrichment> => r.status === 'fulfilled')
      .map((r) => r.value);

    const highCvssCves = enrichedCves.filter((c) => c.cvssScore !== null && c.cvssScore >= 7.0);
    const maxCvss = enrichedCves.reduce<number | null>(
      (max, c) => (c.cvssScore !== null && (max === null || c.cvssScore > max) ? c.cvssScore : max),
      null,
    );

    const riskSignals: RiskSignal[] = [];
    if (kevMatches.length > 0) {
      riskSignals.push({
        type: 'cisa_kev_exploited',
        severity: 'CRITICAL',
        score: 95,
        description: `${kevMatches.length} CISA KEV actively exploited CVE(s) detected on ${targetIp}: ${kevMatches
          .slice(0, 5)
          .map((k) => k.cveID)
          .join(', ')}`,
      });
    } else if (highCvssCves.length > 0) {
      riskSignals.push({
        type: 'nvd_high_cvss',
        severity: 'HIGH',
        score: 75,
        description: `${highCvssCves.length} high-severity CVE(s) (max CVSS ${maxCvss?.toFixed(1)}) on ${targetIp}: ${highCvssCves
          .map((c) => c.cveId)
          .join(', ')}`,
      });
    } else if (uniqueCves.length > 0) {
      riskSignals.push({
        type: 'nvd_cves_detected',
        severity: 'MEDIUM',
        score: 40,
        description: `${uniqueCves.length} CVE(s) reported by InternetDB for ${targetIp}`,
      });
    }

    const relatedEntities: RelatedEntity[] = [];
    if (resolvedFrom) {
      relatedEntities.push({
        kind: EntityKind.IP,
        value: targetIp,
        relation: 'resolves_to',
        confidence: 0.95,
      });
    }

    return {
      data: {
        ip: targetIp,
        resolved_from: resolvedFrom,
        ports: Array.isArray(idb.ports) ? idb.ports : [],
        cpes: Array.isArray(idb.cpes) ? idb.cpes.slice(0, 15) : [],
        tags: Array.isArray(idb.tags) ? idb.tags : [],
        cves_count: uniqueCves.length,
        kev_count: kevMatches.length,
        max_cvss: maxCvss,
        kev_matches: kevMatches,
        enriched_cves: enrichedCves,
        all_cves: uniqueCves.slice(0, 30),
      },
      relatedEntities,
      riskSignals,
    };
  }
}
