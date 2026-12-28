import { createHash } from 'node:crypto';
import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { assertPublicHttpUrl as assertPublicUrl } from './ssrf.util';

/**
 * Pure 32-bit signed MurmurHash3 (x86_32) matching Python mmh3.hash() used by Shodan http.favicon.hash.
 */
export function murmurHash3x86(data: Buffer, seed = 0): number {
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  let h1 = seed >>> 0;
  const len = data.length;
  const nblocks = Math.floor(len / 4);

  for (let i = 0; i < nblocks; i++) {
    let k1 =
      (data[i * 4] & 0xff) |
      ((data[i * 4 + 1] & 0xff) << 8) |
      ((data[i * 4 + 2] & 0xff) << 16) |
      ((data[i * 4 + 3] & 0xff) << 24);
    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);
    h1 ^= k1;
    h1 = (h1 << 13) | (h1 >>> 19);
    h1 = (Math.imul(h1, 5) + 0xe6546b64) >>> 0;
  }

  let k1 = 0;
  const tail = nblocks * 4;
  const rem = len & 3;
  if (rem >= 3) k1 ^= (data[tail + 2] & 0xff) << 16;
  if (rem >= 2) k1 ^= (data[tail + 1] & 0xff) << 8;
  if (rem >= 1) {
    k1 ^= data[tail] & 0xff;
    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);
    h1 ^= k1;
  }

  h1 ^= len;
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;

  return h1 | 0; // signed 32-bit integer (Shodan format)
}

export function computeShodanFaviconHash(iconBytes: Buffer): number {
  const b64 = iconBytes.toString('base64');
  // Python codecs.encode(bytes, 'base64') inserts '\n' every 76 chars + trailing '\n'
  const lines = b64.match(/.{1,76}/g) ?? [];
  const formatted = `${lines.join('\n')}\n`;
  return murmurHash3x86(Buffer.from(formatted, 'utf8'), 0);
}

export class FaviconHashProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'favicon-hash',
    displayName: 'Favicon Hash (mmh3 / Shodan Pivot)',
    description: 'Fetch site favicon, compute Shodan-compatible MurmurHash3 & SHA-256 to pivot across clone/phishing infrastructure',
    supports: [EntityKind.DOMAIN, EntityKind.URL],
    requiresApiKey: false,
    freeTier: 'Direct favicon fetch + mmh3 hash (no API key)',
    homepage: 'https://www.shodan.io',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const base = await assertPublicUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const faviconUrl = `${base.origin}/favicon.ico`;

    const res = await fetch(faviconUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(7_000),
      headers: { 'User-Agent': '0xDash-OSINT/1.0' },
    });

    if (!res.ok) {
      return { data: { favicon_url: faviconUrl, found: false, http_status: res.status } };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 512_000) {
      return { data: { favicon_url: faviconUrl, found: false, size_bytes: buf.length } };
    }

    const mmh3Hash = computeShodanFaviconHash(buf);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    const shodanQuery = `http.favicon.hash:${mmh3Hash}`;

    return {
      data: {
        favicon_url: faviconUrl,
        size_bytes: buf.length,
        content_type: res.headers.get('content-type') || 'image/x-icon',
        mmh3_hash: mmh3Hash,
        sha256,
        shodan_query: shodanQuery,
        shodan_search_url: `https://www.shodan.io/search?query=${encodeURIComponent(shodanQuery)}`,
      },
      relatedEntities: [
        {
          kind: EntityKind.HASH,
          value: sha256,
          relation: 'favicon_sha256',
          confidence: 0.95,
        },
      ],
      riskSignals: [{
        type: 'favicon_fingerprint',
        severity: 'INFO' as const,
        score: 1,
        description: `Favicon fingerprint ready: ${shodanQuery}`,
      }],
    };
  }
}
