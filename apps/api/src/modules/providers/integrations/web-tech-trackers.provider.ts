import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { assertPublicHttpUrl as assertPublicUrl, readCappedText } from './ssrf.util';
import {
  detectTechnologies,
  extractScriptUrls,
  groupDetectedTechnologies,
  parseCookieNames,
  pickSameOriginEntryScript,
} from './wappalyzer-engine';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export class WebTechTrackersProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'web-tech-trackers',
    displayName: 'Wappalyzer Tech Stack + Скриншот & Трекеры',
    description:
      'Deep Wappalyzer-grade technology fingerprinting (100+ languages, frameworks, CMS, servers, CDN, WAF, libraries & versions with CSR SPA bundle probing), live screenshot & analytics trackers',
    supports: [EntityKind.DOMAIN, EntityKind.URL],
    requiresApiKey: false,
    freeTier: 'Direct HTML/header/SPA fingerprinting + screenshot (no API key)',
    homepage: 'https://www.wappalyzer.com',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const initialUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let currentUrl = (await assertPublicUrl(initialUrl)).toString();

    let res: Response | null = null;
    const MAX_HOPS = 4;
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      res = await fetch(currentUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(9_000),
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,ru;q=0.8',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc || hop === MAX_HOPS - 1) break;
        await res.body?.cancel().catch(() => undefined);
        currentUrl = (await assertPublicUrl(new URL(loc, currentUrl).toString())).toString();
        continue;
      }
      break;
    }
    if (!res) throw new Error('Failed to fetch target page');

    const html = await readCappedText(res, 180_000);
    const headersObj: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headersObj[key.toLowerCase()] = value;
    });
    const rawCookies =
      typeof (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
        ? (res.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
        : headersObj['set-cookie']
          ? [headersObj['set-cookie']]
          : [];
    const cookieNames = parseCookieNames(rawCookies);

    // On lightweight CSR SPA shells (e.g. Vite/React/Vue apps with tiny index.html),
    // safely probe up to 120 KB of the primary same-origin JS entry bundle to fingerprint client frameworks.
    let scriptBundleSnippet = '';
    if (html.length < 24_000) {
      const entryScript = pickSameOriginEntryScript(currentUrl, extractScriptUrls(html));
      if (entryScript) {
        try {
          const safeBundleUrl = (await assertPublicUrl(entryScript)).toString();
          const bRes = await fetch(safeBundleUrl, {
            redirect: 'error',
            signal: AbortSignal.timeout(4_500),
            headers: { 'User-Agent': BROWSER_UA },
          });
          if (bRes.ok) {
            scriptBundleSnippet = await readCappedText(bRes, 120_000);
          }
        } catch {
          // Optional SPA bundle probe
        }
      }
    }

    const techDetails = detectTechnologies({
      url: currentUrl,
      headers: headersObj,
      cookies: cookieNames,
      html,
      scriptBundleSnippet,
    });
    const techByGroup = groupDetectedTechnologies(techDetails);
    const technologies = techDetails.map((t) => (t.version ? `${t.name} ${t.version}` : t.name));
    const languages = techDetails.filter((t) => t.group === 'language').map((t) => (t.version ? `${t.name} ${t.version}` : t.name));

    // Reverse Analytics / AdSense / Tracker IDs
    const combined = scriptBundleSnippet ? `${html}\n${scriptBundleSnippet}` : html;
    const gaIds = Array.from(new Set([...(combined.match(/\bUA-\d{4,10}-\d{1,4}\b/g) ?? []), ...(combined.match(/\bG-[A-Z0-9]{6,12}\b/g) ?? [])]));
    const gtmIds = Array.from(new Set(combined.match(/\bGTM-[A-Z0-9]{5,10}\b/g) ?? []));
    const ymIds = Array.from(new Set(Array.from(combined.matchAll(/ym\(\s*(\d{5,10})\s*,/g)).map((m) => `YM-${m[1]}`)));
    const adsenseIds = Array.from(new Set(combined.match(/\bca-pub-\d{10,20}\b/g) ?? []));
    const fbPixels = Array.from(new Set(Array.from(combined.matchAll(/fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/g)).map((m) => `FB-${m[1]}`)));

    const allTrackers = [...gaIds, ...gtmIds, ...ymIds, ...adsenseIds, ...fbPixels];

    // Public Microlink screenshot (best-effort, no API key)
    let screenshotUrl: string | undefined;
    try {
      const mlRes = await fetch(
        `https://api.microlink.io/?url=${encodeURIComponent(currentUrl)}&screenshot=true&meta=false`,
        { signal: AbortSignal.timeout(8_000) },
      );
      if (mlRes.ok) {
        const ml = (await mlRes.json()) as any;
        if (ml.data?.screenshot?.url) screenshotUrl = ml.data.screenshot.url;
      }
    } catch {
      // Optional screenshot
    }

    return {
      data: {
        final_url: currentUrl,
        status_code: res.status,
        screenshot_url: screenshotUrl,
        wappalyzer_count: techDetails.length,
        technologies,
        languages,
        tech_by_group: techByGroup,
        tech_details: techDetails,
        google_analytics_ids: gaIds,
        gtm_ids: gtmIds,
        yandex_metrika_ids: ymIds,
        adsense_ids: adsenseIds,
        facebook_pixels: fbPixels,
      },
      relatedEntities: allTrackers.slice(0, 6).map((trackerId) => ({
        kind: EntityKind.USERNAME,
        value: trackerId,
        relation: 'shares_tracker',
        confidence: 0.95,
      })),
      riskSignals: allTrackers.length > 0 ? [{
        type: 'analytics_trackers_found',
        severity: 'INFO' as const,
        score: 1,
        description: `Found ${allTrackers.length} tracker ID(s) for reverse-analytics pivot: ${allTrackers.slice(0, 4).join(', ')}`,
      }] : [],
    };
  }
}
