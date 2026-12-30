export type PhoneHitCategory = 'social' | 'messenger' | 'classifieds' | 'caller_id' | 'disposable_sms' | 'web';

export interface PhonePlatformRule {
  platform: string;
  category: PhoneHitCategory;
  domains: string[];
}

export const PHONE_PLATFORM_RULES: PhonePlatformRule[] = [
  // Messengers
  { platform: 'Telegram', category: 'messenger', domains: ['t.me', 'telegram.me', 'telegram.dog', 'tgstat.ru', 'tgstat.com', 'telemetr.io', 'telemetr.me', 'combot.org'] },
  { platform: 'WhatsApp', category: 'messenger', domains: ['wa.me', 'api.whatsapp.com', 'chat.whatsapp.com', 'whatsapp.com'] },
  { platform: 'Viber', category: 'messenger', domains: ['viber.com', 'invite.viber.com'] },
  { platform: 'Signal', category: 'messenger', domains: ['signal.me', 'signal.org'] },
  { platform: 'Discord', category: 'messenger', domains: ['discord.com', 'discord.gg'] },
  { platform: 'Skype', category: 'messenger', domains: ['skype.com', 'join.skype.com'] },

  // Social networks
  { platform: 'Instagram', category: 'social', domains: ['instagram.com', 'instagr.am'] },
  { platform: 'Facebook', category: 'social', domains: ['facebook.com', 'fb.com', 'm.facebook.com'] },
  { platform: 'VK', category: 'social', domains: ['vk.com', 'm.vk.com', 'vk.ru'] },
  { platform: 'OK.ru', category: 'social', domains: ['ok.ru', 'odnoklassniki.ru'] },
  { platform: 'TikTok', category: 'social', domains: ['tiktok.com', 'vm.tiktok.com'] },
  { platform: 'X / Twitter', category: 'social', domains: ['x.com', 'twitter.com'] },
  { platform: 'LinkedIn', category: 'social', domains: ['linkedin.com'] },
  { platform: 'YouTube', category: 'social', domains: ['youtube.com', 'youtu.be'] },
  { platform: 'Threads', category: 'social', domains: ['threads.net'] },
  { platform: 'Reddit', category: 'social', domains: ['reddit.com'] },
  { platform: 'Pinterest', category: 'social', domains: ['pinterest.com'] },
  { platform: 'Snapchat', category: 'social', domains: ['snapchat.com'] },
  { platform: 'Twitch', category: 'social', domains: ['twitch.tv'] },
  { platform: 'GitHub', category: 'social', domains: ['github.com'] },
  { platform: 'Habr', category: 'social', domains: ['habr.com'] },
  { platform: 'Pikabu', category: 'social', domains: ['pikabu.ru'] },
  { platform: 'Drive2', category: 'social', domains: ['drive2.ru'] },
  { platform: 'Medium', category: 'social', domains: ['medium.com'] },

  // Classifieds, jobs & business directories
  { platform: 'OLX', category: 'classifieds', domains: ['olx.ua', 'olx.pl', 'olx.kz', 'olx.ro', 'olx.uz', 'olx.com'] },
  { platform: 'Avito', category: 'classifieds', domains: ['avito.ru'] },
  { platform: 'AUTO.RIA', category: 'classifieds', domains: ['auto.ria.com', 'ria.com'] },
  { platform: 'Prom.ua', category: 'classifieds', domains: ['prom.ua'] },
  { platform: 'Work.ua', category: 'classifieds', domains: ['work.ua', 'robota.ua'] },
  { platform: 'HH.ru', category: 'classifieds', domains: ['hh.ru', 'hh.kz', 'hh.ua'] },
  { platform: '2GIS', category: 'classifieds', domains: ['2gis.ru', '2gis.kz', '2gis.ua'] },
  { platform: 'Yelp / Maps', category: 'classifieds', domains: ['yelp.com', 'maps.google.com', 'yellowpages.com'] },

  // Caller ID & anti-spam reputation
  { platform: 'Truecaller', category: 'caller_id', domains: ['truecaller.com'] },
  { platform: 'GetContact', category: 'caller_id', domains: ['getcontact.com'] },
  { platform: 'Sync.me', category: 'caller_id', domains: ['sync.me'] },
  { platform: 'ShouldIAnswer', category: 'caller_id', domains: ['shouldianswer.com', 'shouldianswer.net'] },
  { platform: 'Anti-Spam DB', category: 'caller_id', domains: ['telefonnyjdovidnyk.com.ua', 'kto-zvonil.com', 'neberitrubku.ru', 'mysmsbox.ru', 'who-called.co.uk', 'whocallsme.com', 'tellows.com', 'tellows.de', 'tellows.co.uk', 'unknownphone.com', 'spamcalls.net', 'numlookup.com'] },

  // Disposable / public SMS receivers (burner numbers)
  { platform: 'Disposable SMS', category: 'disposable_sms', domains: ['receive-smss.com', 'sms24.me', 'quackr.io', 'temp-number.org', 'freephonenum.com', 'smstome.com', 'onlinesim.io', 'sms-online.co', 'receive-sms-free.cc', 'temporary-phone-number.com', 'receivesms.co', '7sim.net', 'anonymsms.com'] },
];

export interface PhoneFormatVariants {
  e164: string;
  digits: string;
  national: string;
  nationalWithZero: string;
  spacedInternational: string;
  dashedNational: string;
  parensNational: string;
  altDomestic?: string;
  allSearchVariants: string[];
}

export function buildPhoneSearchFormats(digits: string, dialCode: string): PhoneFormatVariants {
  const e164 = `+${digits}`;
  const national = dialCode ? digits.slice(dialCode.length) : digits;
  const nationalWithZero = national.startsWith('0') ? national : `0${national}`;

  let spacedInternational = e164;
  let dashedNational = national;
  let parensNational = national;
  let altDomestic: string | undefined;

  if (dialCode === '380' && national.length === 9) {
    const a = national.slice(0, 2);
    const b = national.slice(2, 5);
    const c = national.slice(5, 7);
    const d = national.slice(7, 9);
    spacedInternational = `+380 ${a} ${b} ${c} ${d}`;
    dashedNational = `0${a}-${b}-${c}-${d}`;
    parensNational = `(0${a}) ${b}-${c}-${d}`;
    altDomestic = `0${a} ${b} ${c} ${d}`;
  } else if (dialCode === '7' && national.length === 10) {
    const a = national.slice(0, 3);
    const b = national.slice(3, 6);
    const c = national.slice(6, 8);
    const d = national.slice(8, 10);
    spacedInternational = `+7 (${a}) ${b}-${c}-${d}`;
    dashedNational = `8-${a}-${b}-${c}-${d}`;
    parensNational = `8 (${a}) ${b}-${c}-${d}`;
    altDomestic = `8${national}`;
  } else if (dialCode === '1' && national.length === 10) {
    const a = national.slice(0, 3);
    const b = national.slice(3, 6);
    const c = national.slice(6, 10);
    spacedInternational = `+1 (${a}) ${b}-${c}`;
    dashedNational = `${a}-${b}-${c}`;
    parensNational = `(${a}) ${b}-${c}`;
  } else if (national.length >= 9) {
    const a = national.slice(0, 3);
    const b = national.slice(3, 6);
    const c = national.slice(6);
    spacedInternational = dialCode ? `+${dialCode} ${a} ${b} ${c}` : `${a} ${b} ${c}`;
    dashedNational = `${a}-${b}-${c}`;
    parensNational = `(${a}) ${b}-${c}`;
  }

  const allSearchVariants = Array.from(
    new Set(
      [e164, digits, spacedInternational, dashedNational, parensNational, nationalWithZero, altDomestic]
        .filter((v): v is string => Boolean(v && v.trim().length >= 7)),
    ),
  );

  return {
    e164,
    digits,
    national,
    nationalWithZero,
    spacedInternational,
    dashedNational,
    parensNational,
    altDomestic,
    allSearchVariants,
  };
}

export function classifyPhoneHitUrl(url: string): { platform: string; category: PhoneHitCategory; domain: string } {
  let domain = '';
  try {
    domain = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return { platform: 'Web', category: 'web', domain: '' };
  }

  for (const rule of PHONE_PLATFORM_RULES) {
    if (rule.domains.some((d) => domain === d || domain.endsWith(`.${d}`))) {
      return { platform: rule.platform, category: rule.category, domain };
    }
  }
  return { platform: domain || 'Web', category: 'web', domain };
}

/**
 * Checks whether a search result (title + snippet + url) actually references
 * the target phone number (matching at least the national subscriber digits
 * or last 7+ digits) to prevent unrelated search engine noise.
 */
export function matchesPhoneInText(text: string, digits: string, national: string): boolean {
  const onlyDigits = text.replace(/\D/g, '');
  if (!onlyDigits) return false;
  if (onlyDigits.includes(digits)) return true;
  if (national.length >= 7 && onlyDigits.includes(national)) return true;
  const tail7 = digits.slice(-7);
  if (tail7.length === 7 && onlyDigits.includes(tail7)) {
    // Require at least 2 preceding digits or country/area match if only 7-digit tail matched
    const tail9 = digits.slice(-9);
    if (tail9.length >= 9 && onlyDigits.includes(tail9)) return true;
    const tail8 = digits.slice(-8);
    if (tail8.length >= 8 && onlyDigits.includes(tail8)) return true;
  }
  return false;
}

export interface TelegramPhoneProbe {
  found: boolean;
  status: 'FOUND' | 'PRIVACY_PROTECTED' | 'UNREACHABLE';
  name?: string;
  username?: string;
  bio?: string;
  avatar?: string;
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses HTML returned by https://t.me/+<digits> to detect publicly discoverable
 * Telegram profiles linked to a phone number.
 */
export function parseTelegramPhoneHtml(html: string, digits: string): TelegramPhoneProbe {
  if (!html) return { found: false, status: 'UNREACHABLE' };

  const titleMatch = html.match(/<div class="tgme_page_title"[^>]*>([\s\S]*?)<\/div>/i);
  const extraMatch = html.match(/<div class="tgme_page_extra"[^>]*>([\s\S]*?)<\/div>/i);
  const descMatch = html.match(/<div class="tgme_page_description"[^>]*>([\s\S]*?)<\/div>/i);
  const ogImageMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);

  const rawTitle = titleMatch ? decodeBasicEntities(titleMatch[1].replace(/<[^>]+>/g, ' ')) : '';
  const rawExtra = extraMatch ? decodeBasicEntities(extraMatch[1].replace(/<[^>]+>/g, ' ')) : '';
  const rawDesc = descMatch ? decodeBasicEntities(descMatch[1].replace(/<[^>]+>/g, ' ')) : '';
  const ogImage = ogImageMatch ? ogImageMatch[1] : '';

  const isPlaceholderTitle =
    !rawTitle ||
    rawTitle.replace(/\D/g, '') === digits ||
    /^telegram[:\s]/i.test(rawTitle) ||
    /^if you have telegram/i.test(rawDesc);

  const usernameMatch = rawExtra.match(/@([a-zA-Z0-9_]{3,32})/);
  const username = usernameMatch ? usernameMatch[1] : undefined;
  const hasRealAvatar = Boolean(
    ogImage &&
      /^https?:\/\//i.test(ogImage) &&
      !ogImage.includes('telegram.org/img/t_logo'),
  );

  if (!isPlaceholderTitle || username || hasRealAvatar) {
    return {
      found: true,
      status: 'FOUND',
      name: !isPlaceholderTitle ? rawTitle : undefined,
      username,
      bio: rawDesc && !/^if you have telegram/i.test(rawDesc) ? rawDesc.slice(0, 240) : undefined,
      avatar: hasRealAvatar ? ogImage : undefined,
    };
  }

  return { found: false, status: 'PRIVACY_PROTECTED' };
}

export function extractPhoneSnippetIocs(texts: string[]): { usernames: string[]; emails: string[] } {
  const usernames = new Set<string>();
  const emails = new Set<string>();

  for (const raw of texts) {
    if (!raw) continue;
    for (const em of raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? []) {
      const low = em.toLowerCase();
      if (!low.endsWith('.png') && !low.endsWith('.jpg') && !low.includes('example.')) {
        emails.add(low);
      }
    }
    for (const m of raw.matchAll(/(?:^|[\s(,])@([a-zA-Z][a-zA-Z0-9_]{3,31})\b/g)) {
      const u = m[1].toLowerCase();
      if (!['gmail', 'yahoo', 'proton', 'outlook', 'mail', 'yandex', 'icloud'].includes(u)) {
        usernames.add(u);
      }
    }
    for (const m of raw.matchAll(/https?:\/\/(?:www\.)?(?:t\.me|telegram\.me|instagram\.com|tiktok\.com|x\.com|twitter\.com|vk\.com|github\.com)\/@?([a-zA-Z][a-zA-Z0-9_.]{2,31})/gi)) {
      const u = m[1].replace(/\.$/, '').toLowerCase();
      if (!['s', 'joinchat', 'share', 'intent', 'explore', 'p', 'reel', 'reels', 'stories', 'watch', 'search', 'login', 'signup', 'about', 'help', 'privacy'].includes(u)) {
        usernames.add(u);
      }
    }
  }

  return {
    usernames: Array.from(usernames).slice(0, 6),
    emails: Array.from(emails).slice(0, 4),
  };
}

/**
 * Converts E.164 digits (e.g. "12025550143") into an RFC 6116 ENUM DNS domain
 * ("3.4.1.0.5.5.5.2.0.2.1.e164.arpa").
 */
export function buildEnumDomain(digits: string, zone = 'e164.arpa'): string {
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 7 || clean.length > 15) return '';
  return `${clean.split('').reverse().join('.')}.${zone}`;
}

export interface OsmBusinessMatch {
  name: string;
  category?: string;
  address?: string;
  website?: string;
  email?: string;
  lat: number;
  lon: number;
  osmUrl: string;
}

export function parseOsmOverpassPhoneResponse(json: unknown): OsmBusinessMatch[] {
  if (!json || typeof json !== 'object') return [];
  const elements = (json as { elements?: unknown }).elements;
  if (!Array.isArray(elements)) return [];
  const out: OsmBusinessMatch[] = [];
  for (const el of elements) {
    if (!el || typeof el !== 'object') continue;
    const item = el as Record<string, unknown>;
    const tags = item.tags && typeof item.tags === 'object' ? (item.tags as Record<string, unknown>) : {};
    const name = typeof tags.name === 'string' ? tags.name.trim() : '';
    const lat = typeof item.lat === 'number' ? item.lat : typeof (item.center as { lat?: number } | undefined)?.lat === 'number' ? (item.center as { lat: number }).lat : NaN;
    const lon = typeof item.lon === 'number' ? item.lon : typeof (item.center as { lon?: number } | undefined)?.lon === 'number' ? (item.center as { lon: number }).lon : NaN;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const type = typeof item.type === 'string' ? item.type : 'node';
    const id = item.id;
    const addressParts = [tags['addr:city'], tags['addr:street'], tags['addr:housenumber']]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    const category =
      (typeof tags.amenity === 'string' && tags.amenity) ||
      (typeof tags.shop === 'string' && tags.shop) ||
      (typeof tags.office === 'string' && tags.office) ||
      (typeof tags.tourism === 'string' && tags.tourism) ||
      undefined;
    out.push({
      name,
      category,
      address: addressParts.length > 0 ? addressParts.join(', ') : undefined,
      website: typeof tags.website === 'string' ? tags.website : typeof tags['contact:website'] === 'string' ? tags['contact:website'] : undefined,
      email: typeof tags.email === 'string' ? tags.email : typeof tags['contact:email'] === 'string' ? tags['contact:email'] : undefined,
      lat,
      lon,
      osmUrl: `https://www.openstreetmap.org/${type}/${id}`,
    });
    if (out.length >= 5) break;
  }
  return out;
}
