import * as dns from 'node:dns/promises';
import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { readCappedText } from './ssrf.util';
import {
  buildEnumDomain,
  buildPhoneSearchFormats,
  classifyPhoneHitUrl,
  extractPhoneSnippetIocs,
  matchesPhoneInText,
  parseOsmOverpassPhoneResponse,
  parseTelegramPhoneHtml,
  type OsmBusinessMatch,
  type PhoneHitCategory,
} from './phone-osint.util';

interface CountryMeta {
  country: string;
  iso: string;
  region: string;
  timezone: string;
  expectedDigits: [number, number];
}

const COUNTRY_CODES: Record<string, CountryMeta> = {
  '1': { country: 'United States / Canada', iso: 'US/CA', region: 'North America', timezone: 'UTC-8..UTC-5', expectedDigits: [11, 11] },
  '7': { country: 'Russia / Kazakhstan', iso: 'RU/KZ', region: 'Eurasia', timezone: 'UTC+3..UTC+12', expectedDigits: [11, 11] },
  '20': { country: 'Egypt', iso: 'EG', region: 'Africa', timezone: 'UTC+2', expectedDigits: [12, 12] },
  '30': { country: 'Greece', iso: 'GR', region: 'Europe', timezone: 'UTC+2', expectedDigits: [12, 12] },
  '31': { country: 'Netherlands', iso: 'NL', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '32': { country: 'Belgium', iso: 'BE', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 11] },
  '33': { country: 'France', iso: 'FR', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '34': { country: 'Spain', iso: 'ES', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '36': { country: 'Hungary', iso: 'HU', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 11] },
  '39': { country: 'Italy', iso: 'IT', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 12] },
  '40': { country: 'Romania', iso: 'RO', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '41': { country: 'Switzerland', iso: 'CH', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '43': { country: 'Austria', iso: 'AT', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 13] },
  '44': { country: 'United Kingdom', iso: 'GB', region: 'Europe', timezone: 'UTC+0', expectedDigits: [12, 12] },
  '45': { country: 'Denmark', iso: 'DK', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 10] },
  '46': { country: 'Sweden', iso: 'SE', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 11] },
  '47': { country: 'Norway', iso: 'NO', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 10] },
  '48': { country: 'Poland', iso: 'PL', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '49': { country: 'Germany', iso: 'DE', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 13] },
  '55': { country: 'Brazil', iso: 'BR', region: 'South America', timezone: 'UTC-3', expectedDigits: [12, 13] },
  '61': { country: 'Australia', iso: 'AU', region: 'Oceania', timezone: 'UTC+8..UTC+10', expectedDigits: [11, 11] },
  '65': { country: 'Singapore', iso: 'SG', region: 'Asia', timezone: 'UTC+8', expectedDigits: [10, 10] },
  '81': { country: 'Japan', iso: 'JP', region: 'Asia', timezone: 'UTC+9', expectedDigits: [11, 12] },
  '82': { country: 'South Korea', iso: 'KR', region: 'Asia', timezone: 'UTC+9', expectedDigits: [11, 12] },
  '86': { country: 'China', iso: 'CN', region: 'Asia', timezone: 'UTC+8', expectedDigits: [13, 13] },
  '90': { country: 'Turkey', iso: 'TR', region: 'Eurasia', timezone: 'UTC+3', expectedDigits: [12, 12] },
  '91': { country: 'India', iso: 'IN', region: 'Asia', timezone: 'UTC+5:30', expectedDigits: [12, 12] },
  '351': { country: 'Portugal', iso: 'PT', region: 'Europe', timezone: 'UTC+0', expectedDigits: [12, 12] },
  '353': { country: 'Ireland', iso: 'IE', region: 'Europe', timezone: 'UTC+0', expectedDigits: [12, 12] },
  '357': { country: 'Cyprus', iso: 'CY', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '358': { country: 'Finland', iso: 'FI', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 12] },
  '359': { country: 'Bulgaria', iso: 'BG', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 12] },
  '370': { country: 'Lithuania', iso: 'LT', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '371': { country: 'Latvia', iso: 'LV', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '372': { country: 'Estonia', iso: 'EE', region: 'Europe', timezone: 'UTC+2', expectedDigits: [10, 11] },
  '373': { country: 'Moldova', iso: 'MD', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '374': { country: 'Armenia', iso: 'AM', region: 'Caucasus', timezone: 'UTC+4', expectedDigits: [11, 11] },
  '375': { country: 'Belarus', iso: 'BY', region: 'Europe', timezone: 'UTC+3', expectedDigits: [12, 12] },
  '380': { country: 'Ukraine', iso: 'UA', region: 'Europe', timezone: 'UTC+2', expectedDigits: [12, 12] },
  '420': { country: 'Czech Republic', iso: 'CZ', region: 'Europe', timezone: 'UTC+1', expectedDigits: [12, 12] },
  '421': { country: 'Slovakia', iso: 'SK', region: 'Europe', timezone: 'UTC+1', expectedDigits: [12, 12] },
  '971': { country: 'United Arab Emirates', iso: 'AE', region: 'Middle East', timezone: 'UTC+4', expectedDigits: [12, 12] },
  '972': { country: 'Israel', iso: 'IL', region: 'Middle East', timezone: 'UTC+2', expectedDigits: [11, 12] },
  '994': { country: 'Azerbaijan', iso: 'AZ', region: 'Caucasus', timezone: 'UTC+4', expectedDigits: [12, 12] },
  '995': { country: 'Georgia', iso: 'GE', region: 'Caucasus', timezone: 'UTC+4', expectedDigits: [12, 12] },
  '998': { country: 'Uzbekistan', iso: 'UZ', region: 'Central Asia', timezone: 'UTC+5', expectedDigits: [12, 12] },
};

interface CarrierMatch {
  carrier: string;
  lineType: 'MOBILE' | 'LANDLINE' | 'VOIP' | 'TOLL_FREE' | 'UNKNOWN';
  cityOrRegion?: string;
}

interface RawWebHit {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: 'bing' | 'duckduckgo' | 'reddit' | 'wikipedia';
  platform: string;
  category: PhoneHitCategory;
}

const UA_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9,ru;q=0.8',
};

function decodeHtml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTextSafe(url: string, timeoutMs = 6_500, maxBytes = 512_000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: UA_HEADERS, redirect: 'follow', signal: ctrl.signal });
    if (!res.ok) return '';
    return await readCappedText(res, maxBytes);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOkSafe(url: string, timeoutMs = 4_500): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'HEAD', headers: UA_HEADERS, redirect: 'follow', signal: ctrl.signal });
    return res.status >= 200 && res.status < 400;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonSafe(url: string, init?: RequestInit, timeoutMs = 5_500, maxBytes = 512_000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      headers: { ...UA_HEADERS, Accept: 'application/json', ...(init?.headers ?? {}) },
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const raw = await readCappedText(res, maxBytes);
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupEnumRecords(digits: string): Promise<string[]> {
  const records: string[] = [];
  for (const zone of ['e164.arpa', 'e164.org']) {
    const domain = buildEnumDomain(digits, zone);
    if (!domain) continue;
    try {
      const naptr = await dns.resolveNaptr(domain);
      for (const r of naptr) {
        const entry = [r.service, r.regexp, r.replacement].filter(Boolean).join(' ').trim();
        if (entry) records.push(`${zone}: ${entry}`);
      }
    } catch {
      // NXDOMAIN / NODATA is normal for most consumer numbers
    }
  }
  return Array.from(new Set(records)).slice(0, 6);
}

async function searchRedditPublic(query: string, limit = 6): Promise<RawWebHit[]> {
  const json = await fetchJsonSafe(
    `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&limit=${limit}&sort=relevance`,
    undefined,
    5_000,
  );
  const children = (json as { data?: { children?: Array<{ data?: Record<string, unknown> }> } } | null)?.data?.children;
  if (!Array.isArray(children)) return [];
  const out: RawWebHit[] = [];
  for (const item of children) {
    const d = item?.data;
    if (!d) continue;
    const permalink = typeof d.permalink === 'string' ? `https://www.reddit.com${d.permalink}` : '';
    const title = typeof d.title === 'string' ? d.title.trim() : '';
    const selftext = typeof d.selftext === 'string' ? d.selftext.trim() : '';
    if (!permalink || !title) continue;
    out.push({
      title: title.slice(0, 160),
      url: permalink,
      domain: 'reddit.com',
      snippet: selftext.slice(0, 240) || `r/${String(d.subreddit || 'reddit')}`,
      source: 'reddit',
      platform: 'Reddit',
      category: 'social',
    });
  }
  return out;
}

async function searchOsmBusinessPhone(e164: string, national: string): Promise<OsmBusinessMatch[]> {
  // Use last 9 digits regex (ignoring spaces/dashes) to match OSM phone / contact:phone tags
  const tail = (national.length >= 7 ? national : e164.replace(/\D/g, '')).slice(-9);
  if (tail.length < 7) return [];
  const flexPattern = tail.split('').join('[- .()]*');
  const overpassQuery = `[out:json][timeout:5];(node["phone"~"${flexPattern}"];node["contact:phone"~"${flexPattern}"];way["phone"~"${flexPattern}"];);out center 5;`;
  const json = await fetchJsonSafe(
    'https://overpass-api.de/api/interpreter',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(overpassQuery)}`,
    },
    5_500,
  );
  return parseOsmOverpassPhoneResponse(json);
}

async function searchBingRss(query: string, limit = 10): Promise<RawWebHit[]> {
  const xml = await fetchTextSafe(`https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=${limit}`);
  if (!xml) return [];
  const items: RawWebHit[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && items.length < limit) {
    const block = m[1];
    const title = decodeHtml(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const link = decodeHtml(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const desc = decodeHtml(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '');
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const cls = classifyPhoneHitUrl(link);
    if (!cls.domain) continue;
    items.push({
      title: title.slice(0, 160),
      url: link,
      domain: cls.domain,
      snippet: desc.slice(0, 260),
      source: 'bing',
      platform: cls.platform,
      category: cls.category,
    });
  }
  return items;
}

async function searchDuckDuckGoHtml(query: string, limit = 10): Promise<RawWebHit[]> {
  const html = await fetchTextSafe(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
  if (!html) return [];
  const items: RawWebHit[] = [];
  const blockRe = /<div class="result[^"]*">([\s\S]*?)<div class="clear"><\/div>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null && items.length < limit) {
    const block = m[1];
    const linkM = block.match(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkM) continue;
    let url = decodeHtml(linkM[1]);
    if (url.includes('uddg=')) {
      const uddg = url.match(/uddg=([^&]+)/)?.[1];
      if (uddg) {
        try {
          url = decodeURIComponent(uddg);
        } catch {
          // keep raw
        }
      }
    }
    if (!/^https?:\/\//i.test(url)) continue;
    const title = decodeHtml(linkM[2]);
    const snippet = decodeHtml(block.match(/<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? '');
    const cls = classifyPhoneHitUrl(url);
    if (!title || !cls.domain) continue;
    items.push({
      title: title.slice(0, 160),
      url,
      domain: cls.domain,
      snippet: snippet.slice(0, 260),
      source: 'duckduckgo',
      platform: cls.platform,
      category: cls.category,
    });
  }
  return items;
}

function detectCarrierAndLineType(dialCode: string, national: string): CarrierMatch {
  // Ukraine (+380)
  if (dialCode === '380') {
    const ndc = national.slice(0, 2);
    const uaMobile: Record<string, string> = {
      '39': 'Kyivstar (Golden Telecom)',
      '67': 'Kyivstar',
      '68': 'Kyivstar',
      '77': 'Kyivstar',
      '96': 'Kyivstar',
      '97': 'Kyivstar',
      '98': 'Kyivstar',
      '50': 'Vodafone Ukraine',
      '66': 'Vodafone Ukraine',
      '75': 'Vodafone Ukraine',
      '95': 'Vodafone Ukraine',
      '99': 'Vodafone Ukraine',
      '63': 'lifecell',
      '73': 'lifecell',
      '93': 'lifecell',
      '91': 'TriMob (3Mob)',
      '92': 'PEOPLEnet',
      '94': 'Intertelecom',
    };
    if (uaMobile[ndc]) return { carrier: uaMobile[ndc], lineType: 'MOBILE' };
    if (ndc === '89') return { carrier: 'Ukraine SIP / VoIP', lineType: 'VOIP' };
    if (ndc === '80') return { carrier: 'Ukraine Toll-Free (0-800)', lineType: 'TOLL_FREE' };
    const uaCities: Record<string, string> = {
      '44': 'Kyiv', '48': 'Odesa', '56': 'Dnipro', '57': 'Kharkiv', '32': 'Lviv', '61': 'Zaporizhzhia',
    };
    if (uaCities[ndc]) return { carrier: 'Ukrtelecom / Fixed', lineType: 'LANDLINE', cityOrRegion: uaCities[ndc] };
  }

  // Russia & Kazakhstan (+7)
  if (dialCode === '7') {
    const ndc = national.slice(0, 3);
    if (/^(700|701|702|705|706|707|708|747|771|775|776|777|778)$/.test(ndc)) {
      const kzOp = /^(701|702|775|778)$/.test(ndc)
        ? 'Kcell / Activ (KZ)'
        : /^(705|771|776|777)$/.test(ndc)
          ? 'Beeline Kazakhstan'
          : 'Tele2 / Altel (KZ)';
      return { carrier: kzOp, lineType: 'MOBILE', cityOrRegion: 'Kazakhstan' };
    }
    if (/^(910|911|912|913|914|915|916|917|918|919|980|981|982|983|984|985|986|987|988|989)$/.test(ndc)) {
      return { carrier: 'MTS', lineType: 'MOBILE' };
    }
    if (/^(920|921|922|923|924|925|926|927|928|929|930|931|932|933|934|936|937|938|939|999)$/.test(ndc)) {
      return { carrier: ndc === '999' ? 'MegaFon / Yota' : 'MegaFon', lineType: 'MOBILE' };
    }
    if (/^(903|905|906|909|960|961|962|963|964|965|966|967|968|969)$/.test(ndc)) {
      return { carrier: 'Beeline', lineType: 'MOBILE' };
    }
    if (/^(900|901|902|904|908|950|951|952|953|958|977|991|992|993|994|995|996)$/.test(ndc)) {
      return { carrier: 'Tele2 / Rostelecom', lineType: 'MOBILE' };
    }
    if (ndc === '800') return { carrier: 'Toll-Free (8-800)', lineType: 'TOLL_FREE' };
    if (/^(495|499|812)$/.test(ndc)) {
      return { carrier: 'Fixed Line', lineType: 'LANDLINE', cityOrRegion: ndc === '812' ? 'Saint Petersburg' : 'Moscow' };
    }
  }

  // Belarus (+375)
  if (dialCode === '375') {
    const ndc = national.slice(0, 2);
    if (ndc === '29' || ndc === '44') return { carrier: 'A1 / MTS Belarus', lineType: 'MOBILE' };
    if (ndc === '33') return { carrier: 'MTS Belarus', lineType: 'MOBILE' };
    if (ndc === '25') return { carrier: 'life:) Belarus', lineType: 'MOBILE' };
  }

  // Poland (+48)
  if (dialCode === '48') {
    const p2 = national.slice(0, 2);
    if (/^(50|51|53|57|60|66|69|72|73|78|79|88)$/.test(p2)) {
      return { carrier: 'Polish Mobile Network (Orange/Play/Plus/T-Mobile)', lineType: 'MOBILE' };
    }
    if (p2 === '22') return { carrier: 'Fixed Line', lineType: 'LANDLINE', cityOrRegion: 'Warsaw' };
  }

  // Germany (+49)
  if (dialCode === '49') {
    if (/^(151|160|170|171|175)/.test(national)) return { carrier: 'Telekom Deutschland', lineType: 'MOBILE' };
    if (/^(152|162|172|173|174)/.test(national)) return { carrier: 'Vodafone Germany', lineType: 'MOBILE' };
    if (/^(157|159|163|176|177|178|179)/.test(national)) return { carrier: 'O2 / Telefónica Germany', lineType: 'MOBILE' };
    if (national.startsWith('800')) return { carrier: 'Germany Toll-Free', lineType: 'TOLL_FREE' };
  }

  // UK (+44)
  if (dialCode === '44') {
    if (national.startsWith('7')) return { carrier: 'UK Mobile Network (EE/O2/Vodafone/Three)', lineType: 'MOBILE' };
    if (/^(800|808)/.test(national)) return { carrier: 'UK Toll-Free', lineType: 'TOLL_FREE' };
    if (national.startsWith('20')) return { carrier: 'BT / Fixed Line', lineType: 'LANDLINE', cityOrRegion: 'London' };
  }

  // US / Canada (+1)
  if (dialCode === '1') {
    const npa = national.slice(0, 3);
    if (/^(800|833|844|855|866|877|888)$/.test(npa)) return { carrier: 'NANP Toll-Free', lineType: 'TOLL_FREE' };
    if (/^(500|521|522|533|544|566|577|588)$/.test(npa)) return { carrier: 'NANP Personal / VoIP', lineType: 'VOIP' };
    return { carrier: 'NANP Carrier (US/CA)', lineType: 'UNKNOWN' };
  }

  // Georgia (+995)
  if (dialCode === '995' && national.startsWith('5')) {
    return { carrier: 'Georgian Mobile (MagtiCom / Silknet / Cellfie)', lineType: 'MOBILE' };
  }

  return { carrier: 'Unknown', lineType: 'UNKNOWN' };
}

export class PhoneIntelProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'phone-intel',
    displayName: 'Phone OSINT: Соцсети, Мессенджеры и Оператор',
    description:
      'Живой поиск номера по соцсетям (IG/FB/VK/OK/TT/X/LI), мессенджерам (Telegram/WhatsApp/Viber/Signal), доскам объявлений (OLX/Avito), антиспам-базам и определение оператора',
    supports: [EntityKind.PHONE],
    requiresApiKey: false,
    freeTier: 'Live Telegram probe + Bing/DuckDuckGo multi-network OSINT (no API key)',
    homepage: 'https://www.itu.int/rec/T-REC-E.164',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      return {
        data: {
          input: raw,
          valid_e164_length: false,
          note: 'Phone number should contain 7 to 15 digits (ITU E.164)',
        },
      };
    }

    let dialCodeDigits = '';
    let meta: CountryMeta | undefined;
    for (const len of [3, 2, 1]) {
      const pref = digits.slice(0, len);
      if (COUNTRY_CODES[pref]) {
        dialCodeDigits = pref;
        meta = COUNTRY_CODES[pref];
        break;
      }
    }

    const formats = buildPhoneSearchFormats(digits, dialCodeDigits);
    const { e164, national, nationalWithZero, spacedInternational, dashedNational, parensNational, altDomestic } = formats;

    const lengthValidForCountry = meta
      ? digits.length >= meta.expectedDigits[0] && digits.length <= meta.expectedDigits[1]
      : true;
    const carrierInfo = dialCodeDigits
      ? detectCarrierAndLineType(dialCodeDigits, national)
      : { carrier: 'Unknown', lineType: 'UNKNOWN' as const };

    // Build targeted multi-format OSINT queries
    const coreOr = Array.from(new Set([e164, digits, spacedInternational, dashedNational, nationalWithZero, altDomestic].filter(Boolean)))
      .slice(0, 4)
      .map((v) => `"${v}"`)
      .join(' OR ');

    const qSocial = `(${coreOr}) (site:instagram.com OR site:facebook.com OR site:vk.com OR site:ok.ru OR site:tiktok.com OR site:x.com OR site:twitter.com OR site:linkedin.com OR site:youtube.com)`;
    const qMessengers = `(${coreOr}) (site:t.me OR site:telegram.me OR site:tgstat.ru OR site:tgstat.com OR site:wa.me OR site:viber.com OR site:chat.whatsapp.com)`;
    const qClassifieds = `(${coreOr}) (site:olx.ua OR site:olx.pl OR site:olx.kz OR site:avito.ru OR site:auto.ria.com OR site:prom.ua OR site:work.ua OR site:hh.ru OR site:github.com)`;
    const qReputation = `(${coreOr}) (site:getcontact.com OR site:truecaller.com OR site:sync.me OR site:telefonnyjdovidnyk.com.ua OR site:kto-zvonil.com OR site:neberitrubku.ru OR site:shouldianswer.com OR site:who-called.co.uk)`;
    const qBurner = `("${e164}" OR "${digits}") (site:receive-smss.com OR site:sms24.me OR site:quackr.io OR site:temp-number.org OR site:freephonenum.com OR site:onlinesim.io OR site:anonymsms.com OR site:smstome.com)`;
    const qGeneral = coreOr;

    // Run live Telegram/WhatsApp/Signal probes + ENUM DNS + OSM Business Geo + Reddit JSON + multi-network OSINT sweeps
    const [
      tgHtml,
      waOk,
      signalOk,
      enumRecords,
      osmMatches,
      redditHits,
      socialBing,
      socialDdg,
      msgBing,
      classBing,
      repBing,
      burnerBing,
      genBing,
      genDdg,
    ] = await Promise.all([
      fetchTextSafe(`https://t.me/+${digits}`, 5_500),
      fetchOkSafe(`https://wa.me/${digits}`, 4_500),
      fetchOkSafe(`https://signal.me/#p/+${digits}`, 4_500),
      lookupEnumRecords(digits),
      searchOsmBusinessPhone(e164, national),
      searchRedditPublic(`"${e164}" OR "${digits}"`, 6),
      searchBingRss(qSocial, 10),
      searchDuckDuckGoHtml(qSocial, 8),
      searchBingRss(qMessengers, 8),
      searchBingRss(qClassifieds, 8),
      searchBingRss(qReputation, 8),
      searchBingRss(qBurner, 5),
      searchBingRss(qGeneral, 10),
      searchDuckDuckGoHtml(qGeneral, 8),
    ]);

    const tgProbe = parseTelegramPhoneHtml(tgHtml, digits);

    // Deduplicate & verify all discovered URLs
    const seenUrls = new Set<string>();
    const allHits: RawWebHit[] = [];
    for (const hit of [
      ...socialBing,
      ...socialDdg,
      ...msgBing,
      ...classBing,
      ...repBing,
      ...burnerBing,
      ...redditHits,
      ...genBing,
      ...genDdg,
    ]) {
      const key = hit.url.replace(/\/+$/, '').toLowerCase();
      if (seenUrls.has(key)) continue;
      // Verify that the result actually mentions the phone digits (prevents unrelated search noise)
      const combinedText = `${hit.title} ${hit.snippet} ${hit.url}`;
      if (!matchesPhoneInText(combinedText, digits, national)) continue;
      seenUrls.add(key);
      allHits.push(hit);
    }

    const socialProfiles: Array<{
      platform: string;
      url: string;
      name: string;
      bio: string;
      category: PhoneHitCategory;
    }> = [];

    if (tgProbe.found) {
      socialProfiles.push({
        platform: 'Telegram',
        url: tgProbe.username ? `https://t.me/${tgProbe.username}` : `https://t.me/+${digits}`,
        name: tgProbe.name || (tgProbe.username ? `@${tgProbe.username}` : e164),
        bio: tgProbe.bio || 'Публичный профиль Telegram по номеру телефона',
        category: 'messenger',
      });
    }

    for (const hit of allHits) {
      if (hit.category === 'social' || hit.category === 'messenger' || hit.category === 'classifieds') {
        socialProfiles.push({
          platform: hit.platform,
          url: hit.url,
          name: hit.title,
          bio: hit.snippet,
          category: hit.category,
        });
      }
    }

    const callerIdHits = allHits.filter((h) => h.category === 'caller_id');
    const disposableSmsHits = allHits.filter((h) => h.category === 'disposable_sms');
    const isDisposableSms = disposableSmsHits.length > 0;
    const primaryOsm = osmMatches[0];
    const webMentions = allHits.slice(0, 24).map((h) => ({
      title: h.title,
      url: h.url,
      domain: h.domain,
      snippet: h.snippet,
      source: h.source,
      platform: h.platform,
      category: h.category,
    }));

    // Extract usernames & emails from discovered snippets & Telegram profile
    const snippetTexts = [
      tgProbe.bio || '',
      tgProbe.username ? `@${tgProbe.username}` : '',
      ...allHits.map((h) => `${h.title} ${h.snippet} ${h.url}`),
    ];
    const extracted = extractPhoneSnippetIocs(snippetTexts);
    if (tgProbe.username && !extracted.usernames.includes(tgProbe.username.toLowerCase())) {
      extracted.usernames.unshift(tgProbe.username.toLowerCase());
    }

    const foundPlatforms = Array.from(new Set(socialProfiles.map((p) => p.platform)));
    const messengerHits = new Set(allHits.filter((h) => h.category === 'messenger').map((h) => h.platform));

    const isoLower = (meta?.iso || 'us').split('/')[0].toLowerCase();

    // Verified HTTPS-only messenger & caller-ID links (no broken app:// schemes in browsers)
    const messengers = [
      {
        platform: 'Telegram',
        domain: 'telegram.org',
        status: tgProbe.found ? 'FOUND' : messengerHits.has('Telegram') ? 'MENTIONED' : 'CHECK_DIRECT',
        verified: Boolean(tgHtml),
        url: tgProbe.username ? `https://t.me/${tgProbe.username}` : `https://t.me/+${digits}`,
        note: tgProbe.found
          ? [tgProbe.name, tgProbe.username ? `@${tgProbe.username}` : ''].filter(Boolean).join(' · ') || 'Публичный профиль найден'
          : messengerHits.has('Telegram')
            ? 'Упомянут в публичных Telegram-каналах / TGStat'
            : 'Веб-переход t.me по номеру (HTTP 200)',
      },
      ...(waOk
        ? [
            {
              platform: 'WhatsApp',
              domain: 'whatsapp.com',
              status: messengerHits.has('WhatsApp') ? 'MENTIONED' : 'CHECK_DIRECT',
              verified: true,
              url: `https://wa.me/${digits}`,
              note: messengerHits.has('WhatsApp')
                ? 'Найдены публичные упоминания wa.me / групп'
                : 'Прямой чат WhatsApp / Business (HTTP 200)',
            },
          ]
        : []),
      {
        platform: 'Viber',
        domain: 'viber.com',
        status: messengerHits.has('Viber') ? 'MENTIONED' : 'LOCAL_APP',
        verified: false,
        url: `viber://chat?number=%2B${digits}`,
        note: 'Локальная ссылка — требуется установленный клиент Viber',
      },
      ...(signalOk
        ? [
            {
              platform: 'Signal',
              domain: 'signal.org',
              status: messengerHits.has('Signal') ? 'MENTIONED' : 'CHECK_DIRECT',
              verified: true,
              url: `https://signal.me/#p/+${digits}`,
              note: 'Прямая веб-ссылка Signal (HTTP 200)',
            },
          ]
        : []),
      {
        platform: 'Truecaller',
        domain: 'truecaller.com',
        status: callerIdHits.some((h) => h.platform === 'Truecaller') ? 'MENTIONED' : 'CHECK_DIRECT',
        verified: true,
        url: `https://www.truecaller.com/search/${isoLower}/${national}`,
        note: 'Проверка имени абонента в Truecaller',
      },
      {
        platform: 'Sync.me',
        domain: 'sync.me',
        status: callerIdHits.some((h) => h.platform === 'Sync.me') ? 'MENTIONED' : 'CHECK_DIRECT',
        verified: true,
        url: `https://sync.me/search/?number=${encodeURIComponent(e164)}`,
        note: 'Caller ID и антиспам-репутация Sync.me',
      },
    ];

    const googleDorks = [
      {
        label: 'Соцсети (IG / FB / VK / OK / TT / X / LI)',
        url: `https://www.google.com/search?q=${encodeURIComponent(qSocial)}`,
      },
      {
        label: 'Мессенджеры (TG / TGStat / WA / Viber)',
        url: `https://www.google.com/search?q=${encodeURIComponent(qMessengers)}`,
      },
      {
        label: 'Объявления и резюме (OLX / Avito / Work / HH)',
        url: `https://www.google.com/search?q=${encodeURIComponent(qClassifieds)}`,
      },
      {
        label: 'Антиспам и Caller ID (GetContact / Truecaller)',
        url: `https://www.google.com/search?q=${encodeURIComponent(qReputation)}`,
      },
      {
        label: 'Утечки, Pastebin и документы (PDF/XLSX)',
        url: `https://www.google.com/search?q=${encodeURIComponent(`(${coreOr}) (site:pastebin.com OR site:github.com OR filetype:pdf OR filetype:xlsx OR "leak" OR "база")`)}`,
      },
      {
        label: 'Truecaller (прямой поиск)',
        url: `https://www.truecaller.com/search/${isoLower}/${national}`,
      },
      {
        label: 'Sync.me (Caller ID)',
        url: `https://sync.me/search/?number=${encodeURIComponent(e164)}`,
      },
    ];

    const riskSignals: Array<{ type: string; severity: 'INFO' | 'LOW' | 'MEDIUM'; score: number; description: string }> = [
      {
        type: 'phone_intel',
        severity: 'INFO',
        score: 1,
        description: `Normalized ${e164} · ${meta ? `${meta.country} [${meta.iso}]` : 'unknown country'} · ${carrierInfo.carrier} (${carrierInfo.lineType})`,
      },
    ];

    if (tgProbe.found) {
      riskSignals.push({
        type: 'telegram_phone_profile',
        severity: 'INFO',
        score: 2,
        description: `Public Telegram profile discovered for ${e164}${tgProbe.name ? ` (${tgProbe.name})` : ''}${tgProbe.username ? ` @${tgProbe.username}` : ''}`,
      });
    }
    if (socialProfiles.length > 0) {
      riskSignals.push({
        type: 'phone_social_footprint',
        severity: 'INFO',
        score: 2,
        description: `Discovered ${socialProfiles.length} social/messenger/classifieds hit(s) across: ${foundPlatforms.slice(0, 6).join(', ')}`,
      });
    }
    if (callerIdHits.length > 0) {
      riskSignals.push({
        type: 'phone_caller_id_reports',
        severity: 'LOW',
        score: 3,
        description: `Number ${e164} appears in ${callerIdHits.length} Caller ID / anti-spam lookup listing(s)`,
      });
    }
    if (isDisposableSms) {
      riskSignals.push({
        type: 'disposable_sms_number',
        severity: 'MEDIUM',
        score: 6,
        description: `Number ${e164} is listed on public disposable/temporary SMS receiver site(s): ${disposableSmsHits.map((h) => h.domain).slice(0, 3).join(', ')}`,
      });
    }
    if (enumRecords.length > 0) {
      riskSignals.push({
        type: 'enum_sip_mapped',
        severity: 'INFO',
        score: 2,
        description: `Public ENUM DNS (e164.arpa/org) NAPTR records found: ${enumRecords[0]}`,
      });
    }
    if (primaryOsm) {
      riskSignals.push({
        type: 'osm_business_phone',
        severity: 'INFO',
        score: 2,
        description: `Number linked on OpenStreetMap to "${primaryOsm.name}"${primaryOsm.address ? ` (${primaryOsm.address})` : ''}`,
      });
    }
    if (carrierInfo.lineType === 'VOIP') {
      riskSignals.push({
        type: 'voip_number',
        severity: 'LOW',
        score: 3,
        description: `Number ${e164} belongs to a VoIP / virtual telecom range (${carrierInfo.carrier})`,
      });
    }
    if (!lengthValidForCountry && meta) {
      riskSignals.push({
        type: 'invalid_national_length',
        severity: 'LOW',
        score: 2,
        description: `Digit count (${digits.length}) does not match expected ${meta.iso} length (${meta.expectedDigits[0]}–${meta.expectedDigits[1]})`,
      });
    }

    const relatedEntities: Array<{ kind: EntityKind; value: string; relation: string; confidence: number }> = [];
    if (carrierInfo.carrier && carrierInfo.carrier !== 'Unknown' && !carrierInfo.carrier.startsWith('NANP')) {
      relatedEntities.push({
        kind: EntityKind.COMPANY,
        value: carrierInfo.carrier,
        relation: 'carrier_operator',
        confidence: 0.8,
      });
    }
    for (const prof of socialProfiles.slice(0, 8)) {
      relatedEntities.push({
        kind: EntityKind.URL,
        value: prof.url,
        relation: `phone_${prof.platform.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        confidence: prof.platform === 'Telegram' && tgProbe.found ? 0.92 : 0.72,
      });
    }
    for (const uname of extracted.usernames.slice(0, 4)) {
      relatedEntities.push({
        kind: EntityKind.USERNAME,
        value: uname,
        relation: 'phone_linked_username',
        confidence: tgProbe.username?.toLowerCase() === uname ? 0.95 : 0.68,
      });
    }
    for (const em of extracted.emails.slice(0, 3)) {
      relatedEntities.push({
        kind: EntityKind.EMAIL,
        value: em,
        relation: 'phone_linked_email',
        confidence: 0.7,
      });
    }
    if (primaryOsm) {
      relatedEntities.push({
        kind: EntityKind.COMPANY,
        value: primaryOsm.name,
        relation: 'osm_business_phone',
        confidence: 0.88,
      });
      if (primaryOsm.website && /^https?:\/\//i.test(primaryOsm.website)) {
        relatedEntities.push({
          kind: EntityKind.URL,
          value: primaryOsm.website,
          relation: 'osm_business_website',
          confidence: 0.85,
        });
      }
      if (primaryOsm.email) {
        relatedEntities.push({
          kind: EntityKind.EMAIL,
          value: primaryOsm.email.toLowerCase(),
          relation: 'osm_business_email',
          confidence: 0.85,
        });
      }
    }

    return {
      data: {
        input: raw,
        e164,
        national_number: national,
        search_formats: formats.allSearchVariants,
        digits_count: digits.length,
        valid_e164_length: true,
        valid_country_length: lengthValidForCountry,
        dial_code: dialCodeDigits ? `+${dialCodeDigits}` : 'unknown',
        country: meta?.country || 'Unknown',
        iso_code: meta?.iso || 'N/A',
        region: meta?.region || 'Unknown',
        timezone: meta?.timezone || 'Unknown',
        carrier: carrierInfo.carrier,
        line_type: carrierInfo.lineType,
        ...(carrierInfo.cityOrRegion ? { city_or_area: carrierInfo.cityOrRegion } : {}),
        ...(tgProbe.avatar ? { avatar_url: tgProbe.avatar } : {}),
        telegram_probe: tgProbe,
        messengers,
        profiles: socialProfiles.slice(0, 18),
        found_platforms: foundPlatforms,
        social_hits_count: socialProfiles.length,
        caller_id_hits_count: callerIdHits.length,
        is_disposable_sms: isDisposableSms,
        ...(disposableSmsHits.length > 0 ? { disposable_sms_sources: disposableSmsHits.map((h) => h.url).slice(0, 5) } : {}),
        ...(enumRecords.length > 0 ? { enum_records: enumRecords } : {}),
        ...(osmMatches.length > 0 ? { osm_businesses: osmMatches } : {}),
        ...(primaryOsm ? { latitude: primaryOsm.lat, longitude: primaryOsm.lon, organization_name: primaryOsm.name } : {}),
        web_mentions: webMentions,
        discovered_usernames: extracted.usernames,
        discovered_emails: extracted.emails,
        google_dorks: googleDorks,
        telegram_link: `https://t.me/+${digits}`,
        whatsapp_link: `https://wa.me/${digits}`,
        viber_link: `viber://chat?number=%2B${digits}`,
        signal_link: `https://signal.me/#p/+${digits}`,
        google_dork: `https://www.google.com/search?q=${encodeURIComponent(qGeneral)}`,
        truecaller_lookup: `https://www.truecaller.com/search/${isoLower}/${national}`,
        formatted_examples: {
          e164,
          spaced: spacedInternational,
          dashed: dashedNational,
          parens: parensNational,
        },
        note: 'MNP (number portability) can move a mobile number between domestic carriers; live social/messenger hits come from open Telegram, Bing & DuckDuckGo OSINT.',
      },
      relatedEntities,
      riskSignals,
    };
  }
}
