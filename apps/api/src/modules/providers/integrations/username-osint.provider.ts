import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import {
  computeCrossPlatformCorrelations,
  extractIocsFromBios,
  generateHandleVariants,
} from './socmint-utils';

interface PlatformHit {
  platform: string;
  category: 'social' | 'dev' | 'gaming' | 'security';
  url: string;
  name?: string;
  bio?: string;
  avatar?: string;
  followers?: number | string;
  location?: string;
  email?: string;
  company?: string;
  website?: string;
  extra?: Record<string, unknown>;
}

interface WebMention {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: 'bing' | 'duckduckgo';
  favicon: string;
}

function stripTags(s: string): string {
  return decodeHtmlEntities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function extractDomainSafe(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function searchBingRss(query: string, limit = 10): Promise<WebMention[]> {
  const xml = await fetchText(`https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=${limit}`, 7_000);
  if (!xml) return [];
  const items: WebMention[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && items.length < limit) {
    const block = m[1];
    const title = stripTags(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const link = stripTags(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const desc = stripTags(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '');
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const domain = extractDomainSafe(link);
    if (!domain) continue;
    items.push({
      title: title.slice(0, 160),
      url: link,
      domain,
      snippet: desc.slice(0, 240),
      source: 'bing',
      favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
    });
  }
  return items;
}

async function searchDuckDuckGoHtml(query: string, limit = 10): Promise<WebMention[]> {
  const html = await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, 7_000);
  if (!html) return [];
  const items: WebMention[] = [];
  const blockRe = /<div class="result[^"]*">([\s\S]*?)<div class="clear"><\/div>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null && items.length < limit) {
    const block = m[1];
    const linkM = block.match(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkM) continue;
    let url = decodeHtmlEntities(linkM[1]);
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
    const title = stripTags(linkM[2]);
    const snippet = stripTags(block.match(/<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? '');
    const domain = extractDomainSafe(url);
    if (!title || !domain) continue;
    items.push({
      title: title.slice(0, 160),
      url,
      domain,
      snippet: snippet.slice(0, 240),
      source: 'duckduckgo',
      favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
    });
  }
  return items;
}

const UA = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

const API_UA = {
  'User-Agent': '0xDash-OSINT/1.0',
  Accept: 'application/json',
};

async function fetchJson(url: string, timeoutMs = 6_500, init?: RequestInit): Promise<any | null> {
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
      headers: { ...API_UA, ...(init?.headers as Record<string, string> | undefined) },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchText(url: string, timeoutMs = 6_500): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: UA });
    if (!res.ok) return null;
    return (await res.text()).slice(0, 90_000);
  } catch {
    return null;
  }
}

function extractMeta(html: string, property: string): string | undefined {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m1 = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'));
  if (m1?.[1]) return decodeHtmlEntities(m1[1].trim());
  const m2 = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'));
  return m2?.[1] ? decodeHtmlEntities(m2[1].trim()) : undefined;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Extracts a clean handle from either a raw username (`@durov`, `durov`) or a social URL
 * (`https://www.instagram.com/durov/`, `https://tiktok.com/@durov`, `https://t.me/durov`).
 */
export function extractSocialHandle(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (/^https?:\/\//i.test(trimmed) || /^(?:www\.)?(?:t\.me|telegram\.me|instagram\.com|tiktok\.com|x\.com|twitter\.com|vk\.com|github\.com|youtube\.com|threads\.net|reddit\.com|twitch\.tv|kick\.com|pinterest\.com|snapchat\.com|linktr\.ee)\//i.test(trimmed)) {
    try {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const u = new URL(normalized);
      const segments = u.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s) => !['u', 'user', 'users', 'in', 'add', 'p', 'profile', 'member', 'channel', 'c', 's'].includes(s.toLowerCase()));
      if (segments.length > 0) {
        return segments[0].replace(/^@/, '').replace(/\/+$/, '');
      }
    } catch {
      // fall through
    }
  }
  return trimmed.replace(/^@/, '').replace(/^\/+|\/+$/g, '');
}

export class UsernameOsintProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'username-osint',
    displayName: 'Unified Social & ID Scanner (46 платформ: TG, TT, IG, X, VK, GH...)',
    description:
      'Unified deep SOCMINT discovery by username/handle or social URL across 46 platforms (TikTok, Instagram, Telegram, X/Twitter, Threads, YouTube, VK, Bluesky, Keybase, Reddit, GitHub, Kick, Twitch, Roblox, Steam, Linktree, etc.) with live web search mentions & bio/avatar/email/proof extraction',
    supports: [EntityKind.USERNAME, EntityKind.SOCIAL_PROFILE],
    requiresApiKey: false,
    freeTier: 'Public profile APIs & verified page markers (no API key)',
    homepage: 'https://github.com',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const handle = extractSocialHandle(ctx.value);
    if (!handle || !/^[a-zA-Z0-9._-]{2,64}$/.test(handle)) {
      return { data: { input: ctx.value, error: 'Invalid username/handle format' } };
    }
    const enc = encodeURIComponent(handle);
    const lower = handle.toLowerCase();
    const bskyActor = handle.includes('.') ? handle : `${handle}.bsky.social`;

    const probes: Array<Promise<PlatformHit | null>> = [
      // === MAJOR SOCIAL NETWORKS ===
      // 1. TikTok (page + oEmbed fallback)
      Promise.all([
        fetchText(`https://www.tiktok.com/@${enc}`),
        fetchJson(`https://www.tiktok.com/oembed?url=${encodeURIComponent(`https://www.tiktok.com/@${handle}`)}`),
      ]).then(([html, oembed]) => {
        const hasUniqueId =
          html &&
          (html.includes(`"uniqueId":"${handle}"`) ||
            html.toLowerCase().includes(`"uniqueid":"${lower}"`) ||
            (html.includes(`/@${handle}`) && !html.includes("Couldn't find this account")));
        if (!hasUniqueId && !oembed?.author_name) return null;
        const nickMatch = html?.match(/"nickname":"([^"]+)"/);
        const sigMatch = html?.match(/"signature":"([^"]*)"/);
        const followersMatch = html?.match(/"followerCount":(\d+)/);
        const avatarMatch = html?.match(/"avatarLarger":"([^"]+)"/);
        return {
          platform: 'TikTok',
          category: 'social' as const,
          url: `https://www.tiktok.com/@${handle}`,
          name: (nickMatch?.[1] || oembed?.author_name || undefined) as string | undefined,
          bio: sigMatch?.[1]?.replace(/\\n/g, ' ').slice(0, 160) || undefined,
          followers: followersMatch ? Number(followersMatch[1]) : undefined,
          avatar: avatarMatch?.[1]?.replace(/\\u002F/g, '/') || undefined,
        };
      }),

      // 2. Instagram (public profile meta check)
      fetchText(`https://www.instagram.com/${enc}/`).then((html) => {
        if (!html) return null;
        const ogTitle = extractMeta(html, 'og:title');
        const ogDesc = extractMeta(html, 'og:description');
        const ogImg = extractMeta(html, 'og:image');
        const isLoginWallOnly = !ogTitle || ogTitle.toLowerCase() === 'instagram' || ogTitle.toLowerCase().includes('page not found');
        if (isLoginWallOnly && !html.includes(`"username":"${lower}"`)) return null;
        const nameClean = ogTitle ? ogTitle.replace(/\s*\(@[^)]+\).*$/, '').trim() : undefined;
        return {
          platform: 'Instagram',
          category: 'social' as const,
          url: `https://www.instagram.com/${handle}/`,
          name: nameClean || undefined,
          bio: ogDesc?.slice(0, 180) || undefined,
          avatar: ogImg || undefined,
        };
      }),

      // 3. X / Twitter (via public FxTwitter JSON API — rich metadata without API key!)
      fetchJson(`https://api.fxtwitter.com/${enc}`).then((d) => {
        const u = d?.user;
        if (!u?.screen_name) return null;
        return {
          platform: 'X (Twitter)',
          category: 'social' as const,
          url: `https://x.com/${u.screen_name}`,
          name: u.name || undefined,
          bio: typeof u.description === 'string' ? u.description.slice(0, 200) : undefined,
          avatar: u.avatar_url || undefined,
          followers: typeof u.followers === 'number' ? u.followers : undefined,
          location: u.location || undefined,
          website: u.website?.url || undefined,
        };
      }),

      // 4. Telegram (rich t.me profile + bio + avatar + subscriber count)
      fetchText(`https://t.me/${enc}`).then((html) => {
        if (!html || !html.includes('tgme_page_title')) return null;
        const titleM = html.match(/<div class="tgme_page_title"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/i);
        const descM = html.match(/<div class="tgme_page_description"[^>]*>([\s\S]*?)<\/div>/i);
        const extraM = html.match(/<div class="tgme_page_extra"[^>]*>([\s\S]*?)<\/div>/i);
        const imgM = html.match(/<img class="tgme_page_photo_image"[^>]+src="([^"]+)"/i);
        const stripHtml = (s?: string) => (s ? decodeHtmlEntities(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) : undefined);
        return {
          platform: 'Telegram',
          category: 'social' as const,
          url: `https://t.me/${handle}`,
          name: stripHtml(titleM?.[1]),
          bio: stripHtml(descM?.[1])?.slice(0, 180),
          followers: stripHtml(extraM?.[1]),
          avatar: imgM?.[1],
        };
      }),

      // 5. Threads (@handle)
      fetchText(`https://www.threads.net/@${enc}`).then((html) => {
        if (!html) return null;
        const ogTitle = extractMeta(html, 'og:title');
        const ogDesc = extractMeta(html, 'og:description');
        if (!ogTitle || ogTitle.toLowerCase() === 'threads' || !ogTitle.toLowerCase().includes(lower)) return null;
        return {
          platform: 'Threads',
          category: 'social' as const,
          url: `https://www.threads.net/@${handle}`,
          name: ogTitle.replace(/\s*\(@[^)]+\).*$/, '').trim() || undefined,
          bio: ogDesc?.slice(0, 160) || undefined,
        };
      }),

      // 6. YouTube (@handle)
      fetchText(`https://www.youtube.com/@${enc}`).then((html) => {
        if (!html || !html.includes('canonicalBaseUrl') || html.includes('404 Not Found')) return null;
        return {
          platform: 'YouTube',
          category: 'social' as const,
          url: `https://www.youtube.com/@${handle}`,
          name: extractMeta(html, 'og:title'),
          bio: extractMeta(html, 'og:description')?.slice(0, 160),
          avatar: extractMeta(html, 'og:image'),
        };
      }),

      // 7. VK
      fetchText(`https://vk.com/${enc}`).then((html) => {
        if (!html || html.includes('404 Not Found') || html.includes('Page not found') || !html.includes('og:title')) return null;
        const title = extractMeta(html, 'og:title');
        if (!title || title.toLowerCase() === 'vk' || title.toLowerCase().includes('вконтакте')) return null;
        return {
          platform: 'VK',
          category: 'social' as const,
          url: `https://vk.com/${handle}`,
          name: title,
          avatar: extractMeta(html, 'og:image'),
        };
      }),

      // 8. OK.ru
      fetchText(`https://ok.ru/${enc}`).then((html) => {
        if (!html || html.includes('404') || !html.includes('og:title')) return null;
        const title = extractMeta(html, 'og:title');
        if (!title || title.toLowerCase().includes('одноклассники') || title.toLowerCase() === 'ok.ru') return null;
        return { platform: 'OK.ru', category: 'social' as const, url: `https://ok.ru/${handle}`, name: title };
      }),

      // 9. Bluesky (official AT Protocol public API)
      fetchJson(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(bskyActor)}`).then((d) =>
        d?.did
          ? {
              platform: 'Bluesky',
              category: 'social' as const,
              url: `https://bsky.app/profile/${d.handle || bskyActor}`,
              name: d.displayName || undefined,
              bio: d.description?.slice(0, 180) || undefined,
              avatar: d.avatar || undefined,
              followers: d.followersCount,
            }
          : null,
      ),

      // 10. Reddit (JSON API)
      fetchJson(`https://www.reddit.com/user/${enc}/about.json`).then((d) =>
        d?.data?.name
          ? {
              platform: 'Reddit',
              category: 'social' as const,
              url: `https://www.reddit.com/user/${handle}`,
              name: d.data.subreddit?.title || d.data.name,
              bio: d.data.subreddit?.public_description?.slice(0, 180) || undefined,
              avatar: d.data.icon_img ? String(d.data.icon_img).split('?')[0] : undefined,
              followers: (d.data.link_karma ?? 0) + (d.data.comment_karma ?? 0),
            }
          : null,
      ),

      // 11. Pinterest
      fetchText(`https://www.pinterest.com/${enc}/`).then((html) => {
        if (!html || html.includes('User not found') || !html.includes('og:title')) return null;
        const title = extractMeta(html, 'og:title');
        if (!title || title.toLowerCase() === 'pinterest' || !html.toLowerCase().includes(lower)) return null;
        return {
          platform: 'Pinterest',
          category: 'social' as const,
          url: `https://www.pinterest.com/${handle}/`,
          name: title.replace(/\s*\([^)]*\)\s*[-|].*$/, '').trim() || undefined,
          avatar: extractMeta(html, 'og:image'),
        };
      }),

      // 12. Snapchat
      fetchText(`https://www.snapchat.com/add/${enc}`).then((html) => {
        if (!html || html.includes("Sorry, this content was not found") || !html.includes('og:title')) return null;
        const title = extractMeta(html, 'og:title');
        if (!title || title.toLowerCase() === 'snapchat') return null;
        return {
          platform: 'Snapchat',
          category: 'social' as const,
          url: `https://www.snapchat.com/add/${handle}`,
          name: title.replace(/\s*on Snapchat$/i, '').trim() || undefined,
        };
      }),

      // 13. Mastodon.social (JSON API)
      fetchJson(`https://mastodon.social/api/v1/accounts/lookup?acct=${enc}`).then((d) =>
        d?.id
          ? {
              platform: 'Mastodon',
              category: 'social' as const,
              url: d.url || `https://mastodon.social/@${handle}`,
              name: d.display_name || undefined,
              avatar: d.avatar || undefined,
              followers: d.followers_count,
            }
          : null,
      ),

      // 14. Linktree
      fetchText(`https://linktr.ee/${enc}`).then((html) =>
        html && html.includes('__NEXT_DATA__') && !html.includes('The page you’re looking for doesn’t exist') && !html.includes("doesn't exist")
          ? { platform: 'Linktree', category: 'social' as const, url: `https://linktr.ee/${handle}`, name: extractMeta(html, 'og:title') }
          : null,
      ),

      // 15. Medium
      fetchText(`https://medium.com/@${enc}`).then((html) =>
        html && html.includes(`@${handle}`) && !html.includes('PAGE NOT FOUND')
          ? { platform: 'Medium', category: 'social' as const, url: `https://medium.com/@${handle}` }
          : null,
      ),

      // 16. Gravatar (JSON API)
      fetchJson(`https://gravatar.com/${enc}.json`).then((d) => {
        const entry = d?.entry?.[0];
        return entry
          ? {
              platform: 'Gravatar',
              category: 'social' as const,
              url: entry.profileUrl || `https://gravatar.com/${handle}`,
              name: entry.displayName || undefined,
              avatar: entry.thumbnailUrl || undefined,
            }
          : null;
      }),

      // 17. SoundCloud
      fetchText(`https://soundcloud.com/${enc}`).then((html) =>
        html && html.includes('soundcloud://users:')
          ? { platform: 'SoundCloud', category: 'social' as const, url: `https://soundcloud.com/${handle}`, name: extractMeta(html, 'og:title') }
          : null,
      ),

      // 18. Patreon
      fetchText(`https://www.patreon.com/${enc}`).then((html) =>
        html && html.includes('creator-page') && !html.includes('Page Not Found')
          ? { platform: 'Patreon', category: 'social' as const, url: `https://www.patreon.com/${handle}` }
          : null,
      ),

      // 19. Boosty
      fetchText(`https://boosty.to/${enc}`).then((html) =>
        html && html.includes('og:title') && !html.includes('404') && !extractMeta(html, 'og:title')?.toLowerCase().includes('boosty.to')
          ? { platform: 'Boosty', category: 'social' as const, url: `https://boosty.to/${handle}`, name: extractMeta(html, 'og:title') }
          : null,
      ),

      // 20. Behance
      fetchText(`https://www.behance.net/${enc}`).then((html) =>
        html && html.includes('og:title') && !html.includes('Oops! We can’t find that page') && html.toLowerCase().includes(lower)
          ? { platform: 'Behance', category: 'social' as const, url: `https://www.behance.net/${handle}`, name: extractMeta(html, 'og:title') }
          : null,
      ),

      // 21. Dribbble
      fetchText(`https://dribbble.com/${enc}`).then((html) =>
        html && html.includes('profile-name') && !html.includes("Whoops, that page is gone")
          ? { platform: 'Dribbble', category: 'social' as const, url: `https://dribbble.com/${handle}`, name: extractMeta(html, 'og:title') }
          : null,
      ),

      // === DEV & SECURITY PLATFORMS ===
      // 22. GitHub (rich JSON API: email, company, blog, twitter, location)
      fetchJson(`https://api.github.com/users/${enc}`).then((d) =>
        d?.login
          ? {
              platform: 'GitHub',
              category: 'dev' as const,
              url: d.html_url || `https://github.com/${handle}`,
              name: d.name || undefined,
              bio: d.bio || undefined,
              avatar: d.avatar_url || undefined,
              followers: d.followers,
              location: d.location || undefined,
              email: d.email || undefined,
              company: d.company ? String(d.company).replace(/^@/, '').trim() : undefined,
              website: d.blog && /^https?:\/\//i.test(d.blog) ? d.blog : undefined,
              extra: d.twitter_username ? { twitter: d.twitter_username } : undefined,
            }
          : null,
      ),

      // 23. GitLab (JSON API)
      fetchJson(`https://gitlab.com/api/v4/users?username=${enc}`).then((arr) =>
        Array.isArray(arr) && arr.length > 0
          ? {
              platform: 'GitLab',
              category: 'dev' as const,
              url: arr[0].web_url || `https://gitlab.com/${handle}`,
              name: arr[0].name || undefined,
              avatar: arr[0].avatar_url || undefined,
            }
          : null,
      ),

      // 24. Keybase (cryptographically verified proofs!)
      fetchJson(`https://keybase.io/_/api/1.0/user/lookup.json?usernames=${enc}`).then((d) => {
        const u = d?.them?.[0];
        if (!u?.basics?.username) return null;
        const proofs = Array.isArray(u.proofs_summary?.all)
          ? u.proofs_summary.all.map((p: any) => ({ type: p.proof_type, nametag: p.nametag, url: p.service_url }))
          : [];
        return {
          platform: 'Keybase',
          category: 'security' as const,
          url: `https://keybase.io/${u.basics.username}`,
          name: u.profile?.full_name || undefined,
          bio: u.profile?.bio || undefined,
          location: u.profile?.location || undefined,
          avatar: u.pictures?.primary?.url || undefined,
          extra: proofs.length ? { verified_proofs: proofs.slice(0, 10) } : undefined,
        };
      }),

      // 25. Dev.to (JSON API)
      fetchJson(`https://dev.to/api/users/by_username?url=${enc}`).then((d) =>
        d?.username
          ? { platform: 'Dev.to', category: 'dev' as const, url: `https://dev.to/${handle}`, name: d.name || undefined, bio: d.summary || undefined, avatar: d.profile_image || undefined }
          : null,
      ),

      // 26. HackerNews (Firebase JSON API)
      fetchJson(`https://hacker-news.firebaseio.com/v0/user/${enc}.json`).then((d) =>
        d?.id ? { platform: 'HackerNews', category: 'dev' as const, url: `https://news.ycombinator.com/user?id=${handle}`, bio: typeof d.about === 'string' ? d.about.slice(0, 140) : undefined } : null,
      ),

      // 27. Docker Hub (JSON API)
      fetchJson(`https://hub.docker.com/v2/users/${enc}/`).then((d) =>
        d?.username ? { platform: 'DockerHub', category: 'dev' as const, url: `https://hub.docker.com/u/${handle}`, name: d.full_name || undefined } : null,
      ),

      // 28. npm Registry (JSON API)
      fetchJson(`https://registry.npmjs.org/-/v1/search?text=maintainer:${enc}&size=1`).then((d) =>
        (d?.total ?? 0) > 0 ? { platform: 'npm', category: 'dev' as const, url: `https://www.npmjs.com/~${handle}` } : null,
      ),

      // 29. PyPI
      fetchText(`https://pypi.org/user/${enc}/`).then((html) =>
        html && html.includes('author-profile') ? { platform: 'PyPI', category: 'dev' as const, url: `https://pypi.org/user/${handle}/` } : null,
      ),

      // 30. Codeberg (JSON API)
      fetchJson(`https://codeberg.org/api/v1/users/${enc}`).then((d) =>
        d?.login ? { platform: 'Codeberg', category: 'dev' as const, url: `https://codeberg.org/${handle}`, name: d.full_name || undefined } : null,
      ),

      // 31. Bitbucket (JSON API)
      fetchJson(`https://api.bitbucket.org/2.0/users/${enc}`).then((d) =>
        d?.uuid ? { platform: 'Bitbucket', category: 'dev' as const, url: `https://bitbucket.org/${handle}`, name: d.display_name || undefined } : null,
      ),

      // 32. Codeforces (JSON API)
      fetchJson(`https://codeforces.com/api/user.info?handles=${enc}`).then((d) => {
        const u = d?.status === 'OK' ? d.result?.[0] : null;
        return u ? { platform: 'Codeforces', category: 'dev' as const, url: `https://codeforces.com/profile/${handle}`, name: [u.firstName, u.lastName].filter(Boolean).join(' ') || undefined } : null;
      }),

      // 33. Habr
      fetchText(`https://habr.com/ru/users/${enc}/`).then((html) =>
        html && html.includes('tm-user-card') ? { platform: 'Habr', category: 'dev' as const, url: `https://habr.com/ru/users/${handle}/` } : null,
      ),

      // 34. HuggingFace (JSON API)
      fetchJson(`https://huggingface.co/api/users/${enc}/overview`).then((d) =>
        d?.user ? { platform: 'HuggingFace', category: 'dev' as const, url: `https://huggingface.co/${handle}`, name: d.fullname || undefined, avatar: d.avatarUrl || undefined } : null,
      ),

      // 35. Kaggle
      fetchText(`https://www.kaggle.com/${enc}`).then((html) =>
        html && html.includes(`"userName":"${handle}"`) ? { platform: 'Kaggle', category: 'dev' as const, url: `https://www.kaggle.com/${handle}` } : null,
      ),

      // 36. Replit
      fetchText(`https://replit.com/@${enc}`).then((html) =>
        html && html.includes(`"@${handle}"`) && !html.includes('Page not found') ? { platform: 'Replit', category: 'dev' as const, url: `https://replit.com/@${handle}` } : null,
      ),

      // 37. GitHub Gist
      fetchJson(`https://api.github.com/users/${enc}/gists?per_page=1`).then((arr) =>
        Array.isArray(arr) && arr.length > 0 ? { platform: 'GitHub Gist', category: 'dev' as const, url: `https://gist.github.com/${handle}` } : null,
      ),

      // 38. SourceForge
      fetchText(`https://sourceforge.net/u/${enc}/profile/`).then((html) =>
        html && html.includes('user-profile') && !html.includes('Error 404') ? { platform: 'SourceForge', category: 'dev' as const, url: `https://sourceforge.net/u/${handle}/profile/` } : null,
      ),

      // 39. TryHackMe (JSON API)
      fetchJson(`https://tryhackme.com/api/user/exist/${enc}`).then((d) =>
        d?.success === true ? { platform: 'TryHackMe', category: 'security' as const, url: `https://tryhackme.com/p/${handle}` } : null,
      ),

      // 40. HackerOne
      fetchText(`https://hackerone.com/${enc}`).then((html) =>
        html && html.includes(`"username":"${handle}"`) ? { platform: 'HackerOne', category: 'security' as const, url: `https://hackerone.com/${handle}` } : null,
      ),

      // === GAMING & STREAMING ===
      // 41. Twitch
      fetchText(`https://www.twitch.tv/${enc}`).then((html) =>
        html && html.includes(`"login":"${lower}"`) ? { platform: 'Twitch', category: 'gaming' as const, url: `https://www.twitch.tv/${handle}` } : null,
      ),

      // 42. Kick (public JSON API)
      fetchJson(`https://kick.com/api/v2/channels/${enc}`).then((d) =>
        d?.slug
          ? {
              platform: 'Kick',
              category: 'gaming' as const,
              url: `https://kick.com/${d.slug}`,
              name: d.user?.username || d.slug,
              bio: d.user?.bio?.slice(0, 140) || undefined,
              followers: d.followers_count,
              avatar: d.user?.profile_pic || undefined,
            }
          : null,
      ),

      // 43. Steam
      fetchText(`https://steamcommunity.com/id/${enc}`).then((html) => {
        if (!html || html.includes('The specified profile could not be found') || !html.includes('actual_persona_name')) return null;
        const m = html.match(/<span class="actual_persona_name">([^<]+)<\/span>/i);
        return { platform: 'Steam', category: 'gaming' as const, url: `https://steamcommunity.com/id/${handle}`, name: m ? m[1].trim() : undefined };
      }),

      // 44. Roblox (official Users API)
      fetchJson('https://users.roblox.com/v1/usernames/users', 6_500, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: [handle], excludeBannedUsers: false }),
      }).then((d) => {
        const u = Array.isArray(d?.data) ? d.data[0] : null;
        return u?.id
          ? {
              platform: 'Roblox',
              category: 'gaming' as const,
              url: `https://www.roblox.com/users/${u.id}/profile`,
              name: u.displayName || u.name,
            }
          : null;
      }),

      // 45. Chess.com (JSON API)
      fetchJson(`https://api.chess.com/pub/player/${lower}`).then((d) =>
        d?.username
          ? { platform: 'Chess.com', category: 'gaming' as const, url: d.url || `https://www.chess.com/member/${handle}`, name: d.name || undefined, avatar: d.avatar || undefined }
          : null,
      ),

      // 46. Lichess (JSON API)
      fetchJson(`https://lichess.org/api/user/${enc}`).then((d) =>
        d?.id && !d?.disabled ? { platform: 'Lichess', category: 'gaming' as const, url: d.url || `https://lichess.org/@/${handle}`, bio: d.profile?.bio || undefined } : null,
      ),

      // 47. HuggingFace (Public User API)
      fetchJson(`https://huggingface.co/api/users/${enc}/overview`).then((d) =>
        d?.user
          ? {
              platform: 'HuggingFace',
              category: 'dev' as const,
              url: `https://huggingface.co/${d.user}`,
              name: d.fullname || undefined,
              bio: d.details?.slice(0, 140) || undefined,
              avatar: d.avatarUrl || undefined,
              followers: d.numFollowers,
            }
          : null,
      ),

      // 48. LeetCode (Public GraphQL)
      fetchJson('https://leetcode.com/graphql', 6_500, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'query($u:String!){matchedUser(username:$u){username profile{realName aboutMe userAvatar countryName company}}}',
          variables: { u: handle },
        }),
      }).then((d) => {
        const u = d?.data?.matchedUser;
        return u?.username
          ? {
              platform: 'LeetCode',
              category: 'dev' as const,
              url: `https://leetcode.com/u/${u.username}/`,
              name: u.profile?.realName || undefined,
              bio: u.profile?.aboutMe?.slice(0, 140) || undefined,
              avatar: u.profile?.userAvatar || undefined,
              location: u.profile?.countryName || undefined,
              company: u.profile?.company || undefined,
            }
          : null;
      }),

      // 49. Kaggle (Public Profile)
      fetchText(`https://www.kaggle.com/${enc}`).then((html) => {
        if (!html || !html.includes(`"userName":"${handle}"`)) return null;
        const nameM = html.match(/"displayName":"([^"]+)"/);
        return {
          platform: 'Kaggle',
          category: 'dev' as const,
          url: `https://www.kaggle.com/${handle}`,
          name: nameM ? nameM[1] : undefined,
        };
      }),

      // 50. Bluesky (ATProto Public API)
      fetchJson(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(handle.includes('.') ? handle : `${handle}.bsky.social`)}`).then((d) =>
        d?.did
          ? {
              platform: 'Bluesky',
              category: 'social' as const,
              url: `https://bsky.app/profile/${d.handle}`,
              name: d.displayName || undefined,
              bio: d.description?.slice(0, 160) || undefined,
              avatar: d.avatar || undefined,
              followers: d.followersCount,
            }
          : null,
      ),
    ];

    const [settled, bingMentions, ddgMentions] = await Promise.all([
      Promise.allSettled(probes),
      searchBingRss(`"${handle}"`, 10),
      searchDuckDuckGoHtml(`"${handle}"`, 10),
    ]);
    const found: PlatformHit[] = [];
    for (const s of settled) {
      if (s.status === 'fulfilled' && s.value) found.push(s.value);
    }

    // Deduplicate live web search mentions
    const webMentions: WebMention[] = [];
    const seenMentionUrls = new Set<string>();
    for (const item of [...bingMentions, ...ddgMentions]) {
      const norm = item.url.replace(/\/+$/, '').toLowerCase();
      if (seenMentionUrls.has(norm)) continue;
      seenMentionUrls.add(norm);
      webMentions.push(item);
      if (webMentions.length >= 16) break;
    }

    const googleDorks = [
      {
        label: `Google: "${handle}"`,
        query: `"${handle}"`,
        url: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}"`)}`,
      },
      {
        label: 'Соцсети (TT / IG / TG / X / VK)',
        query: `"${handle}" (site:tiktok.com OR site:instagram.com OR site:t.me OR site:x.com OR site:vk.com)`,
        url: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}" (site:tiktok.com OR site:instagram.com OR site:t.me OR site:x.com OR site:vk.com)`)}`,
      },
      {
        label: 'Утечки, Pastebin и код',
        query: `"${handle}" (site:pastebin.com OR site:github.com OR "leak" OR "breach" OR "email")`,
        url: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}" (site:pastebin.com OR site:github.com OR "leak" OR "breach" OR "email")`)}`,
      },
      {
        label: 'Форумы и упоминания',
        query: `"${handle}" (site:reddit.com OR site:habr.com OR site:medium.com OR site:youtube.com)`,
        url: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}" (site:reddit.com OR site:habr.com OR site:medium.com OR site:youtube.com)`)}`,
      },
    ];

    const names = Array.from(new Set(found.map((f) => f.name).filter((v): v is string => Boolean(v))));
    const avatars = Array.from(new Set(found.map((f) => f.avatar).filter((v): v is string => Boolean(v))));
    const locations = Array.from(new Set(found.map((f) => f.location).filter((v): v is string => Boolean(v))));
    const emails = Array.from(new Set(found.map((f) => f.email).filter((v): v is string => Boolean(v))));

    // Scan all profile bios for emails, crypto wallets, alt @handles & domains
    const bioIocs = extractIocsFromBios(
      found.map((f) => f.bio),
      handle,
    );
    for (const em of bioIocs.emails) {
      if (!emails.includes(em)) emails.push(em);
    }
    const crossCorr = computeCrossPlatformCorrelations(found);
    const handleVariants = generateHandleVariants(handle);

    const relatedEntities: Array<{ kind: EntityKind; value: string; relation: string; confidence: number }> = [];
    const seenRel = new Set<string>();
    const pushRel = (kind: EntityKind, value: string | undefined, relation: string, confidence: number) => {
      const clean = (value || '').trim();
      if (!clean) return;
      const key = `${kind}:${clean.toLowerCase()}`;
      if (seenRel.has(key)) return;
      seenRel.add(key);
      relatedEntities.push({ kind, value: clean, relation, confidence });
    };

    for (const p of found.slice(0, 16)) {
      pushRel(EntityKind.SOCIAL_PROFILE, p.url, `profile_${p.platform.toLowerCase().replace(/[^a-z0-9]/g, '')}`, 0.88);
      if (p.email) pushRel(EntityKind.EMAIL, p.email, `${p.platform.toLowerCase()}_email`, 0.94);
      if (p.company) pushRel(EntityKind.COMPANY, p.company, `${p.platform.toLowerCase()}_company`, 0.8);
      if (p.website) pushRel(EntityKind.URL, p.website, `${p.platform.toLowerCase()}_website`, 0.85);
      const kbProofs = Array.isArray(p.extra?.verified_proofs) ? (p.extra!.verified_proofs as Array<{ type: string; nametag: string; url?: string }>) : [];
      for (const pr of kbProofs.slice(0, 6)) {
        if (pr.type === 'dns' || pr.type === 'generic_web_site') pushRel(EntityKind.DOMAIN, pr.nametag, 'keybase_verified_domain', 0.95);
        else if (pr.url && /^https?:\/\//i.test(pr.url)) pushRel(EntityKind.SOCIAL_PROFILE, pr.url, `keybase_verified_${pr.type}`, 0.95);
      }
    }
    for (const em of emails.slice(0, 4)) pushRel(EntityKind.EMAIL, em, 'profile_bio_email', 0.85);
    for (const w of bioIocs.wallets.slice(0, 4)) pushRel(EntityKind.CRYPTO_WALLET, w, 'profile_bio_wallet', 0.92);
    for (const alt of bioIocs.altHandles.slice(0, 4)) pushRel(EntityKind.USERNAME, alt, 'profile_bio_handle', 0.84);
    for (const dom of bioIocs.domains.slice(0, 4)) pushRel(EntityKind.DOMAIN, dom, 'profile_bio_domain', 0.82);
    for (const n of names.slice(0, 3)) {
      if (n.includes(' ') && n.length >= 4 && n.length <= 60) {
        pushRel(EntityKind.PERSON, n, 'discovered_display_name', 0.78);
      } else if (/^[\w.-]{3,32}$/.test(n) && n.toLowerCase() !== lower) {
        pushRel(EntityKind.USERNAME, n, 'alias_name', 0.8);
      }
    }

    const socialPivots = {
      tiktok: `https://www.tiktok.com/@${enc}`,
      instagram: `https://www.instagram.com/${enc}/`,
      telegram: `https://t.me/${enc}`,
      x_twitter: `https://x.com/${enc}`,
      threads: `https://www.threads.net/@${enc}`,
      youtube: `https://www.youtube.com/@${enc}`,
      vk: `https://vk.com/${enc}`,
      facebook: `https://www.facebook.com/${enc}`,
      google_dork: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}" (site:tiktok.com OR site:instagram.com OR site:t.me OR site:x.com OR site:vk.com)`)}`,
    };

    return {
      data: {
        username: handle,
        platforms_checked: probes.length,
        profiles_found: found.length,
        platforms: found.map((f) => f.platform),
        discovered_names: names.slice(0, 8),
        discovered_locations: locations.slice(0, 5),
        discovered_emails: emails.slice(0, 5),
        bio_wallets: bioIocs.wallets,
        bio_alt_handles: bioIocs.altHandles,
        bio_domains: bioIocs.domains,
        handle_variants: handleVariants,
        identity_confidence: crossCorr.score,
        verified_correlations: crossCorr.correlations,
        avatar_url: avatars[0],
        urls: found.map((f) => f.url),
        social_pivots: socialPivots,
        google_dorks: googleDorks,
        web_mentions_count: webMentions.length,
        web_mentions: webMentions,
        details: found.map((f) => ({
          platform: f.platform,
          category: f.category,
          url: f.url,
          ...(f.name ? { name: f.name } : {}),
          ...(f.bio ? { bio: f.bio.slice(0, 160) } : {}),
          ...(f.followers !== undefined ? { followers: f.followers } : {}),
          ...(f.location ? { location: f.location } : {}),
          ...(f.email ? { email: f.email } : {}),
          ...(f.website ? { website: f.website } : {}),
        })),
      },
      relatedEntities,
      riskSignals:
        found.length > 0
          ? [
              {
                type: 'username_socmint_hits',
                severity: found.length >= 6 ? ('LOW' as const) : ('INFO' as const),
                score: Math.min(8, found.length),
                description: `Handle "${handle}" matched on ${found.length}/${probes.length} platforms: ${found.map((f) => f.platform).join(', ')}`,
              },
            ]
          : [],
    };
  }
}
