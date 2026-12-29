const CYRILLIC_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', є: 'ye', ё: 'e',
  ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh',
  ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

export function hasCyrillic(text: string): boolean {
  return /[а-яёіїєґ]/i.test(text);
}

export function transliterateToLatin(text: string): string {
  let out = '';
  for (const ch of text) {
    const low = ch.toLowerCase();
    const mapped = CYRILLIC_MAP[low];
    if (mapped !== undefined) {
      out += ch !== low && mapped.length > 0 ? mapped[0].toUpperCase() + mapped.slice(1) : mapped;
    } else {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function generatePersonHandleCandidates(fullName: string): string[] {
  const latin = hasCyrillic(fullName) ? transliterateToLatin(fullName) : fullName;
  const parts = latin
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((p) => p.length >= 2);
  if (parts.length === 0) return [];
  if (parts.length === 1) {
    const a = parts[0];
    return [a, `${a}_`, `${a}1`, `the${a}`].slice(0, 6);
  }
  const first = parts[0];
  const last = parts[parts.length - 1];
  const candidates = [
    `${first}${last}`,
    `${first}_${last}`,
    `${first}.${last}`,
    `${first[0]}${last}`,
    `${last}${first}`,
    `${last}_${first}`,
    `${first}${last[0]}`,
    `${first}-${last}`,
  ];
  return Array.from(new Set(candidates.filter((c) => c.length >= 4 && c.length <= 32)));
}

export function generateHandleVariants(handle: string): string[] {
  const clean = handle.trim().replace(/^@/, '').toLowerCase();
  if (!clean || clean.length < 3) return [];
  const compact = clean.replace(/[._-]+/g, '');
  const variants = new Set<string>();
  if (compact !== clean && compact.length >= 3) variants.add(compact);
  if (clean.includes('_')) {
    variants.add(clean.replace(/_/g, '.'));
    variants.add(clean.replace(/_/g, '-'));
  } else if (clean.includes('.')) {
    variants.add(clean.replace(/\./g, '_'));
    variants.add(clean.replace(/\./g, '-'));
  } else if (clean.includes('-')) {
    variants.add(clean.replace(/-/g, '_'));
  } else {
    variants.add(`${clean}_`);
    variants.add(`the${clean}`);
    variants.add(`${clean}dev`);
  }
  variants.delete(clean);
  return Array.from(variants).slice(0, 6);
}

export interface BioExtractedIocs {
  emails: string[];
  wallets: string[];
  altHandles: string[];
  domains: string[];
}

export function extractIocsFromBios(bios: Array<string | undefined>, ownHandle?: string): BioExtractedIocs {
  const emails = new Set<string>();
  const wallets = new Set<string>();
  const altHandles = new Set<string>();
  const domains = new Set<string>();
  const ownLow = ownHandle?.trim().replace(/^@/, '').toLowerCase() ?? '';

  for (const raw of bios) {
    if (!raw) continue;
    for (const em of raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? []) {
      emails.add(em.toLowerCase());
    }
    for (const evm of raw.match(/\b0x[a-fA-F0-9]{40}\b/g) ?? []) {
      wallets.add(evm);
    }
    for (const trx of raw.match(/\bT[1-9A-HJ-NP-Za-km-z]{33}\b/g) ?? []) {
      wallets.add(trx);
    }
    for (const btc of raw.match(/\bbc1[a-z0-9]{25,62}\b/gi) ?? []) {
      wallets.add(btc.toLowerCase());
    }
    for (const m of raw.matchAll(/(?:^|[\s(,])@([a-zA-Z0-9_]{3,32})\b/g)) {
      const h = m[1].toLowerCase();
      if (h !== ownLow && !['gmail', 'yahoo', 'proton', 'outlook', 'mail'].includes(h)) {
        altHandles.add(h);
      }
    }
    for (const m of raw.matchAll(/https?:\/\/(?:www\.)?([a-z0-9.-]+\.[a-z]{2,})(?:\/([a-zA-Z0-9_.-]{2,32}))?/gi)) {
      const dom = m[1].toLowerCase();
      if (['t.me', 'telegram.me', 'x.com', 'twitter.com', 'instagram.com', 'github.com', 'tiktok.com'].includes(dom)) {
        const sub = m[2]?.replace(/^@/, '').toLowerCase();
        if (sub && sub !== ownLow && /^[a-z0-9_]{3,32}$/.test(sub) && !['s', 'joinchat', 'share', 'intent'].includes(sub)) {
          altHandles.add(sub);
        }
      } else if (!['bit.ly', 't.co', 'linktr.ee', 'goo.gl'].includes(dom)) {
        domains.add(dom);
      }
    }
  }

  return {
    emails: Array.from(emails).slice(0, 8),
    wallets: Array.from(wallets).slice(0, 6),
    altHandles: Array.from(altHandles).slice(0, 8),
    domains: Array.from(domains).slice(0, 8),
  };
}

export interface CrossPlatformCorrelation {
  signal: string;
  value: string;
  platforms: string[];
}

export function computeCrossPlatformCorrelations(
  hits: Array<{ platform: string; name?: string; location?: string; email?: string; website?: string; company?: string }>,
): { score: number; correlations: CrossPlatformCorrelation[] } {
  const buckets = new Map<string, { signal: string; value: string; platforms: Set<string> }>();
  const add = (signal: string, rawVal: string | undefined, platform: string) => {
    const val = (rawVal || '').trim();
    if (!val || val.length < 3) return;
    const norm = val.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');
    const key = `${signal}:${norm}`;
    const b = buckets.get(key) ?? { signal, value: val, platforms: new Set<string>() };
    b.platforms.add(platform);
    buckets.set(key, b);
  };

  for (const h of hits) {
    add('Имя', h.name, h.platform);
    add('Email', h.email, h.platform);
    add('Сайт', h.website, h.platform);
    add('Локация', h.location, h.platform);
    add('Компания', h.company, h.platform);
  }

  const correlations: CrossPlatformCorrelation[] = [];
  for (const b of buckets.values()) {
    if (b.platforms.size >= 2) {
      correlations.push({
        signal: b.signal,
        value: b.value,
        platforms: Array.from(b.platforms),
      });
    }
  }

  let score = hits.length >= 2 ? 40 : hits.length === 1 ? 25 : 0;
  for (const c of correlations) {
    if (c.signal === 'Email' || c.signal === 'Сайт') score += 28;
    else if (c.signal === 'Имя' || c.signal === 'Компания') score += 18;
    else score += 10;
  }
  return { score: Math.min(100, score), correlations: correlations.slice(0, 8) };
}
