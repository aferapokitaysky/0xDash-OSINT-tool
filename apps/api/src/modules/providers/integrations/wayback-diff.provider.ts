import {
  BaseProvider,
  type ProviderMetadata,
  type ProviderRunContext,
  type ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind, type RiskSignal } from '@osint/types';

const MAX_SNAPSHOT_BYTES = 150 * 1024; // 150 KB cap per archived HTML snapshot

export interface HtmlSnapshotSummary {
  title: string | null;
  metaDescription: string | null;
  externalLinks: string[];
  keyTokens: string[];
  sizeBytes: number;
}

export interface WaybackStructuralDiff {
  titleChanged: boolean;
  earliestTitle: string | null;
  latestTitle: string | null;
  metaDescriptionChanged: boolean;
  earliestMetaDescription: string | null;
  latestMetaDescription: string | null;
  addedLinks: string[];
  removedLinks: string[];
  addedTokens: string[];
  removedTokens: string[];
  sizeDeltaBytes: number;
  earliestTimestamp: string;
  latestTimestamp: string;
  snapshotCount: number;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'are',
  'was', 'were', 'will', 'not', 'but', 'all', 'our', 'you', 'can', 'more',
  'about', 'home', 'page', 'http', 'https', 'www', 'com', 'org', 'net', 'html',
]);

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract `<title>`, `<meta name="description">`, external HTTP(S) links, and key text tokens from HTML.
 */
export function extractHtmlSnapshotSummary(html: string): HtmlSnapshotSummary {
  const capped = html.slice(0, MAX_SNAPSHOT_BYTES);
  const sizeBytes = Buffer.byteLength(capped, 'utf8');

  const titleMatch = capped.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeBasicEntities(titleMatch[1]).slice(0, 200) || null : null;

  const metaMatch =
    capped.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["'][^>]*>/i) ??
    capped.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["'][^>]*>/i);
  const metaDescription = metaMatch
    ? decodeBasicEntities(metaMatch[1]).slice(0, 300) || null
    : null;

  const linkSet = new Set<string>();
  const hrefRegex = /href=["'](https?:\/\/[^"'#\s>]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRegex.exec(capped)) !== null) {
    try {
      const u = new URL(m[1]);
      if (u.hostname.endsWith('archive.org')) continue;
      linkSet.add(`${u.origin}${u.pathname}`.replace(/\/$/, ''));
      if (linkSet.size >= 40) break;
    } catch {
      // ignore malformed URLs
    }
  }

  // Strip scripts, styles, and tags for key token extraction
  const visibleText = capped
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .toLowerCase();

  const tokenFreq = new Map<string, number>();
  const words = visibleText.match(/[a-z][a-z0-9_-]{3,24}/g) ?? [];
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    tokenFreq.set(w, (tokenFreq.get(w) ?? 0) + 1);
  }

  const keyTokens = Array.from(tokenFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([word]) => word);

  return {
    title,
    metaDescription,
    externalLinks: Array.from(linkSet),
    keyTokens,
    sizeBytes,
  };
}

/**
 * Compute a concise structural diff between earliest and latest Wayback snapshots.
 */
export function computeWaybackDiff(
  earliest: HtmlSnapshotSummary,
  latest: HtmlSnapshotSummary,
  earliestTimestamp: string,
  latestTimestamp: string,
  snapshotCount: number,
): WaybackStructuralDiff {
  const earliestLinks = new Set(earliest.externalLinks);
  const latestLinks = new Set(latest.externalLinks);
  const addedLinks = latest.externalLinks.filter((l) => !earliestLinks.has(l)).slice(0, 20);
  const removedLinks = earliest.externalLinks.filter((l) => !latestLinks.has(l)).slice(0, 20);

  const earliestTokens = new Set(earliest.keyTokens);
  const latestTokens = new Set(latest.keyTokens);
  const addedTokens = latest.keyTokens.filter((t) => !earliestTokens.has(t)).slice(0, 15);
  const removedTokens = earliest.keyTokens.filter((t) => !latestTokens.has(t)).slice(0, 15);

  const titleChanged = (earliest.title ?? '') !== (latest.title ?? '');
  const metaDescriptionChanged =
    (earliest.metaDescription ?? '') !== (latest.metaDescription ?? '');

  return {
    titleChanged,
    earliestTitle: earliest.title,
    latestTitle: latest.title,
    metaDescriptionChanged,
    earliestMetaDescription: earliest.metaDescription,
    latestMetaDescription: latest.metaDescription,
    addedLinks,
    removedLinks,
    addedTokens,
    removedTokens,
    sizeDeltaBytes: latest.sizeBytes - earliest.sizeBytes,
    earliestTimestamp,
    latestTimestamp,
    snapshotCount,
  };
}

async function fetchCappedText(url: string, maxBytes: number, timeoutMs = 12_000): Promise<string | null> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': '0xDash-OSINT/1.0' },
  });
  if (!res.ok) return null;

  if (!res.body) {
    const text = await res.text();
    return text.slice(0, maxBytes);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

function formatCdxTimestamp(ts: string): string {
  if (ts.length >= 8) {
    return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
  }
  return ts;
}

export class WaybackDiffProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'wayback-diff',
    displayName: 'Wayback Snapshot Diff Analyzer',
    description:
      'Compare earliest vs latest Internet Archive Wayback Machine HTTP 200 snapshots to detect title, meta description, external link, and content changes',
    supports: [EntityKind.DOMAIN, EntityKind.URL],
    requiresApiKey: false,
    freeTier: 'Public Internet Archive CDX & Wayback API (no API key)',
    homepage: 'https://web.archive.org',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const target = ctx.value.trim();
    const cdxUrl = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(
      target,
    )}&output=json&filter=statuscode:200&collapse=timestamp:6&limit=20`;

    const cdxRes = await fetch(cdxUrl, {
      signal: AbortSignal.timeout(12_000),
      headers: { 'User-Agent': '0xDash-OSINT/1.0' },
    });
    if (!cdxRes.ok) {
      throw new Error(`Wayback CDX returned HTTP ${cdxRes.status}`);
    }

    const rows = (await cdxRes.json()) as unknown;
    if (!Array.isArray(rows) || rows.length <= 1) {
      return {
        data: {
          target,
          snapshotCount: 0,
          note: 'No HTTP 200 Wayback Machine snapshots found',
          archive_url: `https://web.archive.org/web/*/${target}`,
        },
      };
    }

    // CDX default columns: [urlkey, timestamp, original, mimetype, statuscode, digest, length]
    const records = (rows.slice(1) as string[][]).filter(
      (r) => Array.isArray(r) && r.length >= 3 && Boolean(r[1]) && Boolean(r[2]),
    );
    if (records.length === 0) {
      return {
        data: {
          target,
          snapshotCount: 0,
          note: 'No valid Wayback snapshots parsed',
        },
      };
    }

    const earliestRec = records[0];
    const latestRec = records[records.length - 1];
    const earliestTs = earliestRec[1];
    const earliestOrig = earliestRec[2];
    const latestTs = latestRec[1];
    const latestOrig = latestRec[2];

    const isSafeArchivePair = (ts: string, orig: string): boolean => {
      if (!/^\d{4,14}$/.test(ts)) return false;
      try {
        const parsed = new URL(orig.startsWith('http') ? orig : `http://${orig}`);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    };

    if (!isSafeArchivePair(earliestTs, earliestOrig) || !isSafeArchivePair(latestTs, latestOrig)) {
      return {
        data: {
          target,
          snapshotCount: records.length,
          note: 'Skipped snapshot fetch due to invalid Wayback CDX record format',
        },
      };
    }

    const earliestSnapUrl = `https://web.archive.org/web/${encodeURIComponent(earliestTs)}id_/${earliestOrig}`;
    const latestSnapUrl = `https://web.archive.org/web/${encodeURIComponent(latestTs)}id_/${latestOrig}`;

    const [earliestHtmlRes, latestHtmlRes] = await Promise.allSettled([
      fetchCappedText(earliestSnapUrl, MAX_SNAPSHOT_BYTES, 12_000),
      records.length > 1
        ? fetchCappedText(latestSnapUrl, MAX_SNAPSHOT_BYTES, 12_000)
        : Promise.resolve(null),
    ]);

    const earliestHtml =
      earliestHtmlRes.status === 'fulfilled' && earliestHtmlRes.value ? earliestHtmlRes.value : '';
    const latestHtml =
      records.length > 1
        ? latestHtmlRes.status === 'fulfilled' && latestHtmlRes.value
          ? latestHtmlRes.value
          : earliestHtml
        : earliestHtml;

    const earliestSummary = extractHtmlSnapshotSummary(earliestHtml);
    const latestSummary = extractHtmlSnapshotSummary(latestHtml);

    const diff = computeWaybackDiff(
      earliestSummary,
      latestSummary,
      earliestTs,
      latestTs,
      records.length,
    );

    const significantContentChange =
      diff.titleChanged ||
      diff.metaDescriptionChanged ||
      Math.abs(diff.sizeDeltaBytes) >= 4096 ||
      diff.addedLinks.length + diff.removedLinks.length >= 4;

    const riskSignals: RiskSignal[] = [];
    if (records.length > 1 && significantContentChange) {
      riskSignals.push({
        type: 'wayback_content_changed',
        severity: diff.titleChanged ? 'LOW' : 'INFO',
        score: diff.titleChanged ? 25 : 10,
        description: `Wayback content changed (${formatCdxTimestamp(earliestTs)} → ${formatCdxTimestamp(
          latestTs,
        )}): ${diff.titleChanged ? `title "${diff.earliestTitle ?? 'none'}" → "${diff.latestTitle ?? 'none'}"` : `size delta ${diff.sizeDeltaBytes}B, +${diff.addedLinks.length}/-${diff.removedLinks.length} links`}`,
      });
    }

    return {
      data: {
        target,
        ...diff,
        earliest_date: formatCdxTimestamp(earliestTs),
        latest_date: formatCdxTimestamp(latestTs),
        earliest_snapshot_url: `https://web.archive.org/web/${earliestTs}/${earliestOrig}`,
        latest_snapshot_url: `https://web.archive.org/web/${latestTs}/${latestOrig}`,
      },
      riskSignals,
    };
  }
}
