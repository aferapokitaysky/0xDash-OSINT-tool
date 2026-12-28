import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

const NOISE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|css|mp4|mp3|avi|mov)(\?.*)?$/i;

/**
 * Passive Historical URLs Archive provider via Internet Archive Wayback CDX API.
 * Queries public archives only — makes ZERO requests to the target server.
 */
export class WaybackUrlsProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'wayback-urls',
    displayName: 'Wayback URLs Archive',
    description:
      'Пассивный список исторических URL, страниц и эндпоинтов из архива Wayback Machine CDX.',
    supports: [EntityKind.DOMAIN, EntityKind.URL],
    requiresApiKey: false,
    freeTier: 'Public Internet Archive Wayback CDX API (no API key)',
    homepage: 'https://web.archive.org',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const rawVal = ctx.value.trim();
    const host = rawVal.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
    const cdxUrl =
      `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(`*.${host}/*`)}` +
      '&output=json&collapse=urlkey&fl=original,statuscode,mimetype,timestamp&limit=80';

    const res = await fetch(cdxUrl, {
      headers: { 'User-Agent': '0xDash-OSINT/1.0' },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      throw new Error(`Wayback CDX returned HTTP ${res.status}`);
    }

    const rows = (await res.json()) as string[][];
    if (!Array.isArray(rows) || rows.length <= 1) {
      return {
        data: { host, archived_urls_count: 0, note: 'No Wayback Machine archived URLs found' },
      };
    }

    const entries = rows.slice(1);
    const statusCounts: Record<string, number> = {};
    const mimeCounts: Record<string, number> = {};
    const interestingUrls: Array<{ url: string; status: string; mime: string; archive_url: string }> = [];

    for (const [orig, status, mime, ts] of entries) {
      if (!orig) continue;
      statusCounts[status || 'unknown'] = (statusCounts[status || 'unknown'] ?? 0) + 1;
      if (mime) mimeCounts[mime] = (mimeCounts[mime] ?? 0) + 1;
      if (!NOISE_EXT_RE.test(orig) && interestingUrls.length < 25) {
        interestingUrls.push({
          url: orig,
          status: status || '-',
          mime: mime || '-',
          archive_url: `https://web.archive.org/web/${ts}/${orig}`,
        });
      }
    }

    return {
      data: {
        host,
        archived_urls_count: entries.length,
        status_breakdown: statusCounts,
        mime_breakdown: mimeCounts,
        sample_urls: interestingUrls.slice(0, 15).map((u) => u.url),
        wayback_links: interestingUrls.slice(0, 10),
      },
    };
  }
}
