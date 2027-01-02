import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { assertPublicHttpUrl, readCappedText } from './ssrf.util';

export class HttpHeadersProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'http-headers',
    displayName: 'HTTP & Security Headers Probe',
    description: 'Inspect live HTTP status, Server/tech headers, redirect target, page title, and security headers (HSTS/CSP/XFO)',
    supports: [EntityKind.DOMAIN, EntityKind.URL],
    requiresApiKey: false,
    freeTier: 'Direct HTTP probe (no API key)',
    homepage: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const initialUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let currentUrl = (await assertPublicHttpUrl(initialUrl)).toString();
    let res: Response | null = null;

    // Follow up to 3 redirects manually, validating every hop against SSRF
    const MAX_HOPS = 4;
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(8_000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc || hop === MAX_HOPS - 1) break;
        await res.body?.cancel().catch(() => undefined);
        const nextUrl = new URL(loc, currentUrl).toString();
        currentUrl = (await assertPublicHttpUrl(nextUrl)).toString();
        continue;
      }
      break;
    }

    if (!res) throw new Error('HTTP probe failed');

    const html = await readCappedText(res, 32_768);
    const titleMatch = html.match(/<title[^>]*>([^<]{1,160})<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim().replace(/\s+/g, ' ') : undefined;

    const getH = (name: string) => res!.headers.get(name) || undefined;
    const hsts = getH('strict-transport-security');
    const csp = getH('content-security-policy');
    const xfo = getH('x-frame-options');
    const xcto = getH('x-content-type-options');
    const server = getH('server');
    const poweredBy = getH('x-powered-by');

    const missingSec: string[] = [];
    if (!hsts) missingSec.push('HSTS');
    if (!csp) missingSec.push('CSP');
    if (!xfo) missingSec.push('X-Frame-Options');

    return {
      data: {
        requested_url: initialUrl,
        final_url: currentUrl,
        status_code: res.status,
        title,
        server,
        x_powered_by: poweredBy,
        content_type: getH('content-type'),
        hsts: hsts ? 'present' : 'missing',
        csp: csp ? 'present' : 'missing',
        x_frame_options: xfo || 'missing',
        x_content_type_options: xcto || 'missing',
        missing_security_headers: missingSec,
      },
      riskSignals: missingSec.length >= 2 ? [{
        type: 'weak_http_headers',
        severity: 'LOW' as const,
        score: 2,
        description: `Missing security headers on ${currentUrl}: ${missingSec.join(', ')}`,
      }] : [],
    };
  }
}
