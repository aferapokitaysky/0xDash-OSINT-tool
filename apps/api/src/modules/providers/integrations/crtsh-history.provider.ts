import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

/**
 * Passive Certificate Transparency log history provider via public crt.sh JSON API.
 * Makes ZERO requests to the target server.
 */
export class CrtshHistoryProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'crtsh-history',
    displayName: 'SSL History (crt.sh)',
    description:
      'Пассивная история SSL/TLS-сертификатов, издателей и SAN-поддоменов из Certificate Transparency (crt.sh).',
    supports: [EntityKind.DOMAIN],
    requiresApiKey: false,
    freeTier: 'Public crt.sh Certificate Transparency API (no API key)',
    homepage: 'https://crt.sh',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const domain = ctx.value.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    const url = `https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': '0xDash-OSINT/1.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      throw new Error(`crt.sh returned HTTP ${res.status}`);
    }

    const raw = (await res.json()) as Array<{
      issuer_name?: string;
      common_name?: string;
      name_value?: string;
      not_before?: string;
      not_after?: string;
      id?: number;
    }>;

    if (!Array.isArray(raw) || raw.length === 0) {
      return {
        data: { domain, total_certs: 0, note: 'No Certificate Transparency records found' },
      };
    }

    const issuers = new Set<string>();
    const sans = new Set<string>();
    const dates: string[] = [];

    for (const cert of raw.slice(0, 250)) {
      if (cert.issuer_name) {
        const cnMatch = /O=([^,]+)/.exec(cert.issuer_name) || /CN=([^,]+)/.exec(cert.issuer_name);
        issuers.add((cnMatch ? cnMatch[1] : cert.issuer_name).trim());
      }
      if (cert.not_before) dates.push(cert.not_before);
      const names = `${cert.common_name ?? ''}\n${cert.name_value ?? ''}`
        .split(/\s+/)
        .map((s) => s.trim().toLowerCase().replace(/^\*\./, ''))
        .filter((s) => s && (s === domain || s.endsWith(`.${domain}`)) && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s));
      for (const n of names) sans.add(n);
    }

    dates.sort();
    const discoveredSans = Array.from(sans).filter((s) => s !== domain).slice(0, 40);
    const recentCerts = raw.slice(0, 10).map((c) => ({
      id: c.id,
      common_name: c.common_name,
      not_before: c.not_before,
      not_after: c.not_after,
    }));

    return {
      data: {
        domain,
        total_certs: raw.length,
        first_seen: dates[0] ?? null,
        last_seen: dates[dates.length - 1] ?? null,
        issuers: Array.from(issuers).slice(0, 10),
        unique_sans_count: discoveredSans.length,
        discovered_sans: discoveredSans.slice(0, 20),
        recent_certs: recentCerts,
      },
      relatedEntities: discoveredSans.slice(0, 10).map((sub) => ({
        kind: EntityKind.DOMAIN,
        value: sub,
        relation: 'ct_san_subdomain',
        confidence: 0.85,
      })),
    };
  }
}
