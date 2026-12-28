import {
  BaseProvider,
  type ProviderMetadata,
  type ProviderRunContext,
  type ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind, type RelatedEntity, type RiskSignal } from '@osint/types';

export interface PeeringDbNetworkSummary {
  id?: number;
  name?: string;
  aka?: string;
  website?: string;
  policyGeneral?: string;
  policyUrl?: string;
  infoType?: string;
  infoScope?: string;
  infoTraffic?: string;
  infoPrefixes4?: number;
  infoPrefixes6?: number;
  irrAsSet?: string;
  ixCount?: number;
  facCount?: number;
  lookingGlass?: string;
}

export interface BgpPeerSummary {
  asn: number;
  name?: string;
  countryCode?: string;
}

/**
 * Normalize an ASN string like "AS13335", "as 13335", or "13335" into bare digits "13335".
 */
export function normalizeAsn(input: string): string | null {
  const cleaned = input.trim().replace(/^AS\s*/i, '');
  if (!/^\d{1,10}$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num <= 0 || num > 4_294_967_295) return null;
  return String(num);
}

/**
 * Parse the first network object from a PeeringDB `/api/net?asn=...` response.
 */
export function parsePeeringDbResponse(payload: unknown): PeeringDbNetworkSummary | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data) || data.length === 0) return null;
  const net = data[0] as Record<string, unknown>;
  if (!net || typeof net !== 'object') return null;

  return {
    id: typeof net.id === 'number' ? net.id : undefined,
    name: typeof net.name === 'string' && net.name ? net.name : undefined,
    aka: typeof net.aka === 'string' && net.aka ? net.aka : undefined,
    website: typeof net.website === 'string' && net.website ? net.website : undefined,
    policyGeneral: typeof net.policy_general === 'string' && net.policy_general ? net.policy_general : undefined,
    policyUrl: typeof net.policy_url === 'string' && net.policy_url ? net.policy_url : undefined,
    infoType: typeof net.info_type === 'string' && net.info_type ? net.info_type : undefined,
    infoScope: typeof net.info_scope === 'string' && net.info_scope ? net.info_scope : undefined,
    infoTraffic: typeof net.info_traffic === 'string' && net.info_traffic ? net.info_traffic : undefined,
    infoPrefixes4: typeof net.info_prefixes4 === 'number' ? net.info_prefixes4 : undefined,
    infoPrefixes6: typeof net.info_prefixes6 === 'number' ? net.info_prefixes6 : undefined,
    irrAsSet: typeof net.irr_as_set === 'string' && net.irr_as_set ? net.irr_as_set : undefined,
    ixCount: typeof net.ix_count === 'number' ? net.ix_count : undefined,
    facCount: typeof net.fac_count === 'number' ? net.fac_count : undefined,
    lookingGlass: typeof net.looking_glass === 'string' && net.looking_glass ? net.looking_glass : undefined,
  };
}

/**
 * Extract deduplicated IPv4/IPv6 peer ASNs from a BGPView `/asn/{asn}/peers` payload.
 */
export function parseBgpViewPeers(payload: unknown, limit = 15): BgpPeerSummary[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = (payload as { data?: Record<string, unknown> }).data;
  if (!data || typeof data !== 'object') return [];

  const seen = new Set<number>();
  const peers: BgpPeerSummary[] = [];

  for (const key of ['ipv4_peers', 'ipv6_peers'] as const) {
    const list = data[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const asn = typeof rec.asn === 'number' ? rec.asn : Number(rec.asn);
      if (!Number.isInteger(asn) || asn <= 0 || seen.has(asn)) continue;
      seen.add(asn);
      peers.push({
        asn,
        name: typeof rec.name === 'string' ? rec.name : undefined,
        countryCode: typeof rec.country_code === 'string' ? rec.country_code : undefined,
      });
      if (peers.length >= limit) return peers;
    }
  }
  return peers;
}

function isValidHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

async function fetchJsonSafe(url: string, timeoutMs = 10_000): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: 'application/json',
      'User-Agent': '0xDash-OSINT/1.0',
    },
  });
  if (!res.ok) return null;
  return (await res.json()) as Record<string, unknown>;
}

export class BgpViewPeeringDbProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'bgpview-peeringdb',
    displayName: 'BGPView & PeeringDB Intel',
    description:
      'Query BGPView and PeeringDB for ASN routing details, announced prefixes, BGP peers, IXPs, peering policy, and network facilities',
    supports: [EntityKind.ASN, EntityKind.IP],
    requiresApiKey: false,
    freeTier: 'Public BGPView & PeeringDB REST APIs (no API key)',
    homepage: 'https://bgpview.io',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const rawValue = ctx.value.trim();
    let targetAsn: string | null = null;
    let ipInfo: Record<string, unknown> | null = null;
    const originatingAsns: Array<{ asn: number; name?: string; prefix?: string }> = [];

    if (ctx.entityKind === EntityKind.ASN) {
      targetAsn = normalizeAsn(rawValue);
      if (!targetAsn) {
        return { data: null };
      }
    } else {
      const ipJson = await fetchJsonSafe(
        `https://api.bgpview.io/ip/${encodeURIComponent(rawValue)}`,
        10_000,
      ).catch(() => null);

      const data = ipJson?.data as Record<string, unknown> | undefined;
      if (data && typeof data === 'object') {
        ipInfo = data;
        const prefixes = Array.isArray(data.prefixes) ? data.prefixes : [];
        const seenAsns = new Set<number>();
        for (const p of prefixes) {
          if (!p || typeof p !== 'object') continue;
          const prefObj = p as Record<string, unknown>;
          const asnObj = prefObj.asn as Record<string, unknown> | undefined;
          const asnNum = typeof asnObj?.asn === 'number' ? asnObj.asn : Number(asnObj?.asn);
          if (Number.isInteger(asnNum) && asnNum > 0 && !seenAsns.has(asnNum)) {
            seenAsns.add(asnNum);
            originatingAsns.push({
              asn: asnNum,
              name: typeof asnObj?.name === 'string' ? asnObj.name : undefined,
              prefix: typeof prefObj.prefix === 'string' ? prefObj.prefix : undefined,
            });
          }
        }
        if (originatingAsns.length > 0) {
          targetAsn = String(originatingAsns[0].asn);
        }
      }
    }

    let asnData: Record<string, unknown> | null = null;
    let ipv4Prefixes: string[] = [];
    let ipv6Prefixes: string[] = [];
    let peers: BgpPeerSummary[] = [];
    let peeringDb: PeeringDbNetworkSummary | null = null;

    if (targetAsn) {
      const encodedAsn = encodeURIComponent(targetAsn);
      const [asnRes, prefRes, peersRes, pdbRes] = await Promise.allSettled([
        fetchJsonSafe(`https://api.bgpview.io/asn/${encodedAsn}`, 10_000),
        ctx.entityKind === EntityKind.ASN
          ? fetchJsonSafe(`https://api.bgpview.io/asn/${encodedAsn}/prefixes`, 10_000)
          : Promise.resolve(null),
        fetchJsonSafe(`https://api.bgpview.io/asn/${encodedAsn}/peers`, 10_000),
        fetchJsonSafe(`https://www.peeringdb.com/api/net?asn=${encodedAsn}`, 10_000),
      ]);

      if (asnRes.status === 'fulfilled' && asnRes.value?.data && typeof asnRes.value.data === 'object') {
        asnData = asnRes.value.data as Record<string, unknown>;
      }
      if (prefRes.status === 'fulfilled' && prefRes.value?.data && typeof prefRes.value.data === 'object') {
        const pd = prefRes.value.data as Record<string, unknown>;
        if (Array.isArray(pd.ipv4_prefixes)) {
          ipv4Prefixes = pd.ipv4_prefixes
            .slice(0, 20)
            .map((p) => (p && typeof p === 'object' ? String((p as Record<string, unknown>).prefix ?? '') : ''))
            .filter(Boolean);
        }
        if (Array.isArray(pd.ipv6_prefixes)) {
          ipv6Prefixes = pd.ipv6_prefixes
            .slice(0, 10)
            .map((p) => (p && typeof p === 'object' ? String((p as Record<string, unknown>).prefix ?? '') : ''))
            .filter(Boolean);
        }
      }
      if (peersRes.status === 'fulfilled' && peersRes.value) {
        peers = parseBgpViewPeers(peersRes.value, 15);
      }
      if (pdbRes.status === 'fulfilled' && pdbRes.value) {
        peeringDb = parsePeeringDbResponse(pdbRes.value);
      }
    }

    if (!ipInfo && !asnData && !peeringDb) {
      return { data: null };
    }

    const orgName =
      (typeof asnData?.name === 'string' && asnData.name) ||
      (typeof asnData?.description_short === 'string' && asnData.description_short) ||
      peeringDb?.name ||
      originatingAsns[0]?.name;

    const websiteCandidate =
      peeringDb?.website ||
      (typeof asnData?.website === 'string' ? asnData.website : undefined);

    const relatedEntities: RelatedEntity[] = [];
    const seenRelated = new Set<string>();
    const pushRelated = (entity: RelatedEntity) => {
      const key = `${entity.kind}:${entity.value.toLowerCase()}:${entity.relation}`;
      if (!seenRelated.has(key)) {
        seenRelated.add(key);
        relatedEntities.push(entity);
      }
    };

    if (ctx.entityKind === EntityKind.IP) {
      for (const orig of originatingAsns.slice(0, 4)) {
        pushRelated({
          kind: EntityKind.ASN,
          value: `AS${orig.asn}`,
          relation: 'announced_by',
          confidence: 0.95,
        });
      }
    }

    for (const peer of peers.slice(0, 8)) {
      if (targetAsn && String(peer.asn) === targetAsn) continue;
      pushRelated({
        kind: EntityKind.ASN,
        value: `AS${peer.asn}`,
        relation: 'peering_asn',
        confidence: 0.8,
      });
    }

    if (orgName) {
      pushRelated({
        kind: EntityKind.COMPANY,
        value: orgName,
        relation: 'asn_org',
        confidence: 0.9,
      });
    }

    if (isValidHttpUrl(websiteCandidate)) {
      pushRelated({
        kind: EntityKind.URL,
        value: websiteCandidate,
        relation: 'peering_website',
        confidence: 0.85,
      });
    }

    const riskSignals: RiskSignal[] = [
      {
        type: 'bgp_peering_intel',
        severity: 'INFO',
        score: 1,
        description: [
          targetAsn ? `AS${targetAsn}` : rawValue,
          orgName ? `(${orgName})` : null,
          peers.length > 0 ? `${peers.length} sampled peers` : null,
          peeringDb?.policyGeneral ? `policy: ${peeringDb.policyGeneral}` : null,
          peeringDb?.ixCount !== undefined ? `${peeringDb.ixCount} IXPs` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      },
    ];

    return {
      data: {
        query: rawValue,
        entity_kind: ctx.entityKind,
        asn: targetAsn ? `AS${targetAsn}` : undefined,
        organization: orgName,
        description: typeof asnData?.description_short === 'string' ? asnData.description_short : undefined,
        country_code: typeof asnData?.country_code === 'string' ? asnData.country_code : undefined,
        rir:
          typeof (asnData?.rir_allocation as Record<string, unknown> | undefined)?.rir_name === 'string'
            ? (asnData?.rir_allocation as Record<string, unknown>).rir_name
            : undefined,
        ptr_record: typeof ipInfo?.ptr_record === 'string' ? ipInfo.ptr_record : undefined,
        originating_asns: originatingAsns.length > 0 ? originatingAsns : undefined,
        ipv4_prefixes: ipv4Prefixes,
        ipv6_prefixes: ipv6Prefixes,
        peers,
        peeringdb: peeringDb,
        bgpview_url: targetAsn
          ? `https://bgpview.io/asn/${encodeURIComponent(targetAsn)}`
          : `https://bgpview.io/ip/${encodeURIComponent(rawValue)}`,
        peeringdb_url: peeringDb?.id
          ? `https://www.peeringdb.com/net/${peeringDb.id}`
          : undefined,
      },
      relatedEntities,
      riskSignals,
    };
  }
}
