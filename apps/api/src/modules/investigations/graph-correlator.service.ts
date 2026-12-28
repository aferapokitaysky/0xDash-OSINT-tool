import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SessionUser } from '@osint/types';
import { AccessControlService } from '../../common/access-control.service';
import { PrismaService } from '../prisma/prisma.service';

export interface CorrelatedLink {
  fromId: string;
  toId: string;
  fromLabel: string;
  toLabel: string;
  reason: string;
  sharedValue: string;
  confidence: number;
}

export interface CorrelateHiddenLinksResult {
  investigationId: string;
  discovered: number;
  links: CorrelatedLink[];
}

interface EntityNode {
  id: string;
  value: string;
  kind: string;
  latestResults: Map<string, Record<string, unknown>>;
}

interface ExtractedFingerprint {
  key: string;
  reason: string;
  sharedValue: string;
  confidence: number;
}

const GENERIC_CDN_ORGS = [
  'cloudflare',
  'amazon',
  'aws',
  'cloudfront',
  'google',
  'microsoft',
  'azure',
  'akamai',
  'fastly',
  'digitalocean',
  'hetzner',
  'ovh',
  'linode',
  'vultr',
  'oracle',
  'alibaba',
  'automattic',
  'shopify',
  'vercel',
  'netlify',
  'github',
  'incapsula',
  'imperva',
  'sucuri',
  'ddos-guard',
];

const GENERIC_PUBLIC_NS_PATTERNS = [
  'cloudflare.com',
  'awsdns-',
  'googledomains.com',
  'google.com',
  'azure-dns.',
  'domaincontrol.com',
  'registrar-servers.com',
  'dns-parking.com',
  'name-services.com',
  'nsone.net',
  'akam.net',
  'fastly.net',
  'vercel-dns.com',
  'digitalocean.com',
  'linode.com',
  'hetzner.',
  'ovh.net',
  'yandex.net',
  'reg.ru',
  'nic.ru',
  'timeweb.ru',
  'beget.com',
  'hostinger.',
  'wixdns.net',
  'wordpress.com',
];

const GENERIC_SAN_SUFFIXES = [
  'cloudflare.com',
  'cloudflaressl.com',
  'fastly.net',
  'akamaiedge.net',
  'amazonaws.com',
  'herokuapp.com',
  'vercel.app',
  'netlify.app',
  'github.io',
  'azurewebsites.net',
  'appspot.com',
  'myshopify.com',
  'wordpress.com',
];

const MAX_ENTITIES_PER_BUCKET = 25;
const MAX_TOTAL_LINKS = 200;

@Injectable()
export class GraphCorrelatorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
  ) {}

  async correlateHiddenLinks(
    investigationId: string,
    user: SessionUser,
  ): Promise<CorrelateHiddenLinksResult> {
    const investigation = await this.prisma.investigation.findUnique({
      where: { id: investigationId },
      select: { id: true },
    });
    if (!investigation) {
      throw new NotFoundException(`Investigation ${investigationId} not found`);
    }

    const allowed = await this.accessControl.canAccessInvestigation(
      user,
      investigationId,
    );
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const accessibleEntity = this.accessControl.entityAccessWhere(user);

    const attached = await this.prisma.investigationEntity.findMany({
      where: { investigationId },
      select: { entityId: true },
      take: 150,
    });

    const entityIds = new Set<string>(attached.map((row) => row.entityId));

    if (entityIds.size > 0 && entityIds.size < 150) {
      const seedIds = Array.from(entityIds);
      const relations = await this.prisma.entityRelation.findMany({
        where: {
          OR: [{ fromId: { in: seedIds } }, { toId: { in: seedIds } }],
          from: accessibleEntity,
          to: accessibleEntity,
        },
        select: { fromId: true, toId: true },
        take: 250,
      });

      for (const rel of relations) {
        if (entityIds.size >= 150) break;
        entityIds.add(rel.fromId);
        if (entityIds.size >= 150) break;
        entityIds.add(rel.toId);
      }
    }

    if (entityIds.size < 2) {
      return { investigationId, discovered: 0, links: [] };
    }

    const entities = await this.prisma.entity.findMany({
      where: {
        id: { in: Array.from(entityIds) },
        ...accessibleEntity,
      },
      select: {
        id: true,
        value: true,
        kind: true,
        results: {
          where: { status: 'OK' },
          orderBy: { fetchedAt: 'desc' },
          take: 40,
          select: {
            provider: true,
            data: true,
          },
        },
      },
    });

    const nodes: EntityNode[] = entities.map((ent) => {
      const latestResults = new Map<string, Record<string, unknown>>();
      for (const res of ent.results) {
        if (
          !latestResults.has(res.provider) &&
          res.data &&
          typeof res.data === 'object' &&
          !Array.isArray(res.data)
        ) {
          latestResults.set(res.provider, res.data as Record<string, unknown>);
        }
      }
      return {
        id: ent.id,
        value: ent.value,
        kind: ent.kind,
        latestResults,
      };
    });

    const buckets = new Map<
      string,
      {
        reason: string;
        sharedValue: string;
        confidence: number;
        entities: Map<string, EntityNode>;
      }
    >();

    for (const node of nodes) {
      const fingerprints = this.extractFingerprints(node);
      for (const fp of fingerprints) {
        let bucket = buckets.get(fp.key);
        if (!bucket) {
          bucket = {
            reason: fp.reason,
            sharedValue: fp.sharedValue,
            confidence: fp.confidence,
            entities: new Map(),
          };
          buckets.set(fp.key, bucket);
        } else if (fp.confidence > bucket.confidence) {
          bucket.confidence = fp.confidence;
        }
        bucket.entities.set(node.id, node);
      }
    }

    // Track best confidence per unordered entity pair for EntityRelation upsert
    const pairUpserts = new Map<
      string,
      { fromId: string; toId: string; confidence: number }
    >();
    const discoveredLinks: CorrelatedLink[] = [];
    const seenLinkKeys = new Set<string>();

    for (const bucket of buckets.values()) {
      if (bucket.entities.size < 2 || bucket.entities.size > MAX_ENTITIES_PER_BUCKET) {
        continue;
      }

      const list = Array.from(bucket.entities.values()).sort((a, b) =>
        a.id.localeCompare(b.id),
      );

      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          if (discoveredLinks.length >= MAX_TOTAL_LINKS) break;

          const from = list[i];
          const to = list[j];
          const pairKey = `${from.id}|${to.id}`;
          const linkDedupKey = `${pairKey}|${bucket.reason}|${bucket.sharedValue}`;
          if (seenLinkKeys.has(linkDedupKey)) continue;
          seenLinkKeys.add(linkDedupKey);

          discoveredLinks.push({
            fromId: from.id,
            toId: to.id,
            fromLabel: from.value,
            toLabel: to.value,
            reason: bucket.reason,
            sharedValue: bucket.sharedValue,
            confidence: bucket.confidence,
          });

          const existingPair = pairUpserts.get(pairKey);
          if (!existingPair || bucket.confidence > existingPair.confidence) {
            pairUpserts.set(pairKey, {
              fromId: from.id,
              toId: to.id,
              confidence: bucket.confidence,
            });
          }
        }
        if (discoveredLinks.length >= MAX_TOTAL_LINKS) break;
      }
    }

    // Upsert inferred_link relations in DB
    for (const pair of pairUpserts.values()) {
      await this.prisma.entityRelation.upsert({
        where: {
          fromId_toId_relation_source: {
            fromId: pair.fromId,
            toId: pair.toId,
            relation: 'inferred_link',
            source: 'graph-correlator',
          },
        },
        update: {
          confidence: pair.confidence,
        },
        create: {
          fromId: pair.fromId,
          toId: pair.toId,
          relation: 'inferred_link',
          source: 'graph-correlator',
          confidence: pair.confidence,
        },
      });
    }

    return {
      investigationId,
      discovered: discoveredLinks.length,
      links: discoveredLinks,
    };
  }

  private extractFingerprints(node: EntityNode): ExtractedFingerprint[] {
    const fps: ExtractedFingerprint[] = [];
    const results = node.latestResults;

    // 1. Analytics trackers (web-tech-trackers) — confidence 0.95
    const trackersData = results.get('web-tech-trackers');
    if (trackersData) {
      const trackerFields = [
        'google_analytics_ids',
        'gtm_ids',
        'yandex_metrika_ids',
        'adsense_ids',
        'facebook_pixels',
        'trackers',
      ];
      for (const field of trackerFields) {
        const vals = this.asStringArray(trackersData[field]);
        for (const rawId of vals) {
          const norm = rawId.trim().toUpperCase();
          if (norm.length < 5) continue;
          fps.push({
            key: `tracker:${norm}`,
            reason: 'Shared analytics tracker',
            sharedValue: norm,
            confidence: 0.95,
          });
        }
      }
    }

    // 2. Favicon mmh3_hash (favicon-hash) — confidence 0.95
    const faviconData = results.get('favicon-hash');
    if (faviconData) {
      const mmh3 = faviconData.mmh3_hash;
      if (
        (typeof mmh3 === 'number' && Number.isFinite(mmh3) && mmh3 !== 0) ||
        (typeof mmh3 === 'string' && mmh3.trim() !== '' && mmh3.trim() !== '0')
      ) {
        const val = String(mmh3).trim();
        fps.push({
          key: `favicon_mmh3:${val}`,
          reason: 'Shared favicon mmh3 hash',
          sharedValue: val,
          confidence: 0.95,
        });
      }
    }

    // 3. SSL fingerprint_sha256 & san_domains (ssl-cert) — confidence 0.95
    const sslData = results.get('ssl-cert');
    if (sslData) {
      const fpSha256 = this.asNonEmptyString(sslData.fingerprint_sha256);
      if (fpSha256 && fpSha256.length >= 16) {
        const norm = fpSha256.toUpperCase();
        fps.push({
          key: `ssl_fp:${norm}`,
          reason: 'Shared SSL certificate fingerprint',
          sharedValue: norm,
          confidence: 0.95,
        });
      }

      const sanDomains = this.asStringArray(sslData.san_domains);
      for (const rawDomain of sanDomains) {
        const dom = rawDomain.trim().replace(/^\*\./, '').toLowerCase();
        if (!dom || !dom.includes('.') || this.isGenericSanDomain(dom)) continue;
        fps.push({
          key: `ssl_san:${dom}`,
          reason: 'Shared SSL SAN domain',
          sharedValue: dom,
          confidence: 0.95,
        });
      }
    }

    // 4. ASN + ISP/org (ip-geo, bgp-asn, bgpview-peeringdb) — confidence 0.85
    const asnOrgPairs = this.extractAsnOrgPairs(results);
    for (const { asn, org } of asnOrgPairs) {
      if (this.isGenericCdnOrg(org)) continue;
      const key = `asn_org:${asn}|${org.toLowerCase()}`;
      fps.push({
        key,
        reason: 'Shared ASN / hosting infrastructure',
        sharedValue: `${asn} (${org})`,
        confidence: 0.85,
      });
    }

    // 5. PGP fingerprints (pgp-keyserver) — confidence 0.95
    const pgpData = results.get('pgp-keyserver');
    if (pgpData) {
      const fingerprints = this.asStringArray(pgpData.fingerprints);
      for (const rawFp of fingerprints) {
        const norm = rawFp.trim().replace(/\s+/g, '').toUpperCase();
        if (norm.length < 8) continue;
        fps.push({
          key: `pgp_fp:${norm}`,
          reason: 'Shared PGP key fingerprint',
          sharedValue: norm,
          confidence: 0.95,
        });
      }
    }

    // 6. Registrar + NS combo (rdap-whois, whois, dns) — confidence 0.85
    const registrar = this.extractRegistrar(results);
    const nonGenericNsRoots = this.extractNonGenericNsRoots(results);
    if (registrar && nonGenericNsRoots.length > 0) {
      const normReg = registrar.toLowerCase();
      for (const nsRoot of nonGenericNsRoots) {
        fps.push({
          key: `registrar_ns:${normReg}|${nsRoot}`,
          reason: 'Shared registrar & nameserver infrastructure',
          sharedValue: `${registrar} + ${nsRoot}`,
          confidence: 0.85,
        });
      }
    }

    return fps;
  }

  private extractAsnOrgPairs(
    results: Map<string, Record<string, unknown>>,
  ): Array<{ asn: string; org: string }> {
    const pairs: Array<{ asn: string; org: string }> = [];
    const seen = new Set<string>();

    const pushPair = (rawAsn?: string | null, rawOrg?: string | null) => {
      if (!rawAsn || !rawOrg) return;
      const asnMatch = String(rawAsn).trim().match(/^(?:AS)?(\d+)$/i);
      if (!asnMatch) return;
      const asn = `AS${asnMatch[1]}`;
      const org = String(rawOrg).trim().replace(/\s+/g, ' ');
      if (org.length < 2) return;
      const key = `${asn}|${org.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      pairs.push({ asn, org });
    };

    const ipGeo = results.get('ip-geo');
    if (ipGeo) {
      const asn = this.asNonEmptyString(ipGeo.asn);
      const org =
        this.asNonEmptyString(ipGeo.organization) ||
        this.asNonEmptyString(ipGeo.isp);
      pushPair(asn, org);
    }

    const bgpAsn = results.get('bgp-asn');
    if (bgpAsn) {
      const holder = this.asNonEmptyString(bgpAsn.holder);
      const asns = this.asStringArray(bgpAsn.asns);
      const singleAsn = this.asNonEmptyString(bgpAsn.asn);
      if (singleAsn) asns.push(singleAsn);
      for (const asn of asns) {
        pushPair(asn, holder);
      }
    }

    const bgpView = results.get('bgpview-peeringdb');
    if (bgpView) {
      const org =
        this.asNonEmptyString(bgpView.org) ||
        this.asNonEmptyString(bgpView.name) ||
        this.asNonEmptyString(bgpView.holder) ||
        this.asNonEmptyString(bgpView.isp) ||
        this.asNonEmptyString(bgpView.description);
      const asns = this.asStringArray(bgpView.asns);
      const singleAsn =
        this.asNonEmptyString(bgpView.asn) ||
        (typeof bgpView.asn === 'number' ? `AS${bgpView.asn}` : null);
      if (singleAsn) asns.push(singleAsn);
      for (const asn of asns) {
        pushPair(asn, org);
      }
    }

    return pairs;
  }

  private extractRegistrar(
    results: Map<string, Record<string, unknown>>,
  ): string | null {
    const rdap = results.get('rdap-whois');
    if (rdap) {
      const reg = this.asNonEmptyString(rdap.registrar);
      if (reg) return reg;
    }

    const whois = results.get('whois');
    if (whois) {
      const directReg =
        this.asNonEmptyString(whois.Registrar) ||
        this.asNonEmptyString(whois.registrar);
      if (directReg) return directReg;

      for (const val of Object.values(whois)) {
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          const rec = val as Record<string, unknown>;
          const reg =
            this.asNonEmptyString(rec.Registrar) ||
            this.asNonEmptyString(rec.registrar);
          if (reg) return reg;
        }
      }
    }

    return null;
  }

  private extractNonGenericNsRoots(
    results: Map<string, Record<string, unknown>>,
  ): string[] {
    const rawNameservers: string[] = [];

    const rdap = results.get('rdap-whois');
    if (rdap) {
      rawNameservers.push(...this.asStringArray(rdap.nameservers));
    }

    const dns = results.get('dns');
    if (dns) {
      rawNameservers.push(...this.asStringArray(dns.ns));
    }

    const whois = results.get('whois');
    if (whois) {
      for (const val of Object.values(whois)) {
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          const rec = val as Record<string, unknown>;
          rawNameservers.push(
            ...this.asStringArray(rec['Name Server']),
            ...this.asStringArray(rec.nameservers),
          );
        }
      }
    }

    const roots = new Set<string>();
    for (const rawNs of rawNameservers) {
      const host = rawNs.trim().replace(/\.$/, '').toLowerCase();
      if (!host || !host.includes('.')) continue;
      if (this.isGenericPublicNs(host)) continue;
      const parts = host.split('.');
      const root = parts.length >= 2 ? parts.slice(-2).join('.') : host;
      if (!this.isGenericPublicNs(root)) {
        roots.add(root);
      }
    }

    return Array.from(roots);
  }

  private isGenericCdnOrg(org: string): boolean {
    const lower = org.toLowerCase();
    return GENERIC_CDN_ORGS.some((cdn) => lower.includes(cdn));
  }

  private isGenericPublicNs(ns: string): boolean {
    const lower = ns.toLowerCase();
    return GENERIC_PUBLIC_NS_PATTERNS.some((pat) => lower.includes(pat));
  }

  private isGenericSanDomain(domain: string): boolean {
    const lower = domain.toLowerCase();
    return GENERIC_SAN_SUFFIXES.some(
      (suffix) => lower === suffix || lower.endsWith(`.${suffix}`),
    );
  }

  private asNonEmptyString(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private asStringArray(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter(Boolean);
    }
    if (typeof value === 'string' && value.trim()) {
      return [value.trim()];
    }
    return [];
  }
}
