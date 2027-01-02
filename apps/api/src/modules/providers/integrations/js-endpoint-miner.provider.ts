import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { assertPublicHttpUrl as assertPublicUrl, readCappedText } from './ssrf.util';

export class JsEndpointMinerProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'js-endpoint-miner',
    displayName: 'JS Bundle & API / Cloud Bucket Miner',
    description: 'Inspect page HTML & same-origin JS bundles to extract hidden /api/ routes, S3/GCS buckets, Telegram links, and emails',
    supports: [EntityKind.DOMAIN, EntityKind.URL],
    requiresApiKey: false,
    freeTier: 'Direct passive JS bundle analysis (no API key)',
    homepage: 'https://owasp.org',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const target = await assertPublicUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const res = await fetch(target.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': '0xDash-OSINT/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await readCappedText(res, 120_000);

    // Find up to 3 same-origin JS bundles (bounded regex avoids backtracking)
    const scriptSrcs = Array.from(html.matchAll(/<script[^>]{1,512}src=["']([^"']{1,512}\.js[^"']{0,128})["']/gi))
      .map((m) => m[1])
      .map((src) => {
        try { return new URL(src, target.origin); } catch { return null; }
      })
      .filter((u): u is URL => Boolean(u && u.origin === target.origin))
      .slice(0, 3);

    const jsBodies = await Promise.all(
      scriptSrcs.map(async (u) => {
        try {
          const safeScript = await assertPublicUrl(u.toString());
          const r = await fetch(safeScript.toString(), { redirect: 'manual', signal: AbortSignal.timeout(6_000) });
          return r.ok ? await readCappedText(r, 120_000) : '';
        } catch {
          return '';
        }
      }),
    );

    const corpus = [html, ...jsBodies].join('\n');

    const apiRoutes = Array.from(new Set(corpus.match(/["'`](\/api\/[a-zA-Z0-9_./-]{2,64})["'`]/g)?.map((s) => s.slice(1, -1)) ?? [])).slice(0, 20);
    const cloudBuckets = Array.from(
      new Set([
        ...(corpus.match(/https?:\/\/[a-z0-9.-]+\.s3[a-z0-9.-]*\.amazonaws\.com[^\s"'`<>]*/gi) ?? []),
        ...(corpus.match(/https?:\/\/storage\.googleapis\.com\/[a-z0-9._-]+/gi) ?? []),
        ...(corpus.match(/https?:\/\/[a-z0-9-]+\.blob\.core\.windows\.net\/[a-z0-9._-]+/gi) ?? []),
      ]),
    ).slice(0, 10);
    const telegramLinks = Array.from(new Set(corpus.match(/https?:\/\/(?:t\.me|telegram\.me)\/[a-zA-Z0-9_]{3,40}/gi) ?? [])).slice(0, 8);
    const emails = Array.from(
      new Set(
        (corpus.match(/\b[a-zA-Z0-9._%+-]{2,64}@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}\b/g) ?? [])
          .map((e) => e.toLowerCase())
          .filter((e) => !e.endsWith('.png') && !e.endsWith('.jpg') && !e.endsWith('.svg')),
      ),
    ).slice(0, 10);

    const relatedEntities: NonNullable<ProviderRunResult<any>['relatedEntities']> = [
      ...emails.slice(0, 4).map((em) => ({ kind: EntityKind.EMAIL, value: em, relation: 'js_discovered_email', confidence: 0.85 })),
      ...cloudBuckets.slice(0, 4).map((b) => ({ kind: EntityKind.URL, value: b, relation: 'cloud_bucket', confidence: 0.9 })),
      ...telegramLinks.slice(0, 3).map((t) => ({ kind: EntityKind.URL, value: t, relation: 'telegram_link', confidence: 0.9 })),
    ];

    return {
      data: {
        target: target.toString(),
        js_bundles_scanned: scriptSrcs.length,
        api_endpoints: apiRoutes,
        cloud_buckets: cloudBuckets,
        telegram_links: telegramLinks,
        discovered_emails: emails,
      },
      relatedEntities,
      riskSignals: cloudBuckets.length > 0 ? [{
        type: 'cloud_bucket_referenced',
        severity: 'LOW' as const,
        score: 3,
        description: `JS bundles reference ${cloudBuckets.length} cloud storage bucket(s): ${cloudBuckets.slice(0, 2).join(', ')}`,
      }] : [],
    };
  }
}
