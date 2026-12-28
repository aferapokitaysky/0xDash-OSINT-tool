import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

async function fetchJsonSafe(url: string, timeoutMs = 6_000): Promise<any | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': '0xDash-OSINT/1.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export class SocialProfilesDeepProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'social-profiles-deep',
    displayName: 'Deep SOCMINT (Keybase, Bluesky, GitHub, Reddit, GitLab, HN)',
    description: 'Extract rich profile metadata, avatars, bios, locations, verified cryptographic proofs (Keybase), emails & linked websites across major platforms',
    supports: [EntityKind.USERNAME, EntityKind.SOCIAL_PROFILE],
    requiresApiKey: false,
    freeTier: 'Free public JSON APIs (no API key)',
    homepage: 'https://keybase.io',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim().replace(/^@/, '');
    const username = raw.includes('/') ? raw.split('/').filter(Boolean).pop() || raw : raw;
    if (!username || !/^[a-zA-Z0-9._-]{2,64}$/.test(username)) {
      return { data: { input: raw, error: 'Invalid username format' } };
    }

    const bskyActor = username.includes('.') ? username : `${username}.bsky.social`;

    const [keybase, bsky, github, reddit, gitlab, hn, lichess] = await Promise.all([
      fetchJsonSafe(`https://keybase.io/_/api/1.0/user/lookup.json?username=${encodeURIComponent(username)}`),
      fetchJsonSafe(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(bskyActor)}`),
      fetchJsonSafe(`https://api.github.com/users/${encodeURIComponent(username)}`),
      fetchJsonSafe(`https://www.reddit.com/user/${encodeURIComponent(username)}/about.json`),
      fetchJsonSafe(`https://gitlab.com/api/v4/users?username=${encodeURIComponent(username)}`),
      fetchJsonSafe(`https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(username)}.json`),
      fetchJsonSafe(`https://lichess.org/api/user/${encodeURIComponent(username)}`),
    ]);

    const foundProfiles: Array<Record<string, any>> = [];
    const relatedEntities: Array<{ kind: EntityKind; value: string; relation: string; confidence: number }> = [];
    const seenRelated = new Set<string>();
    let avatarUrl: string | undefined;

    const addRel = (kind: EntityKind, value: string | undefined | null, relation: string, confidence: number) => {
      const clean = (value || '').trim();
      if (!clean) return;
      const key = `${kind}:${clean.toLowerCase()}`;
      if (seenRelated.has(key)) return;
      seenRelated.add(key);
      relatedEntities.push({ kind, value: clean, relation, confidence });
    };

    // 1. Keybase (cryptographically verified cross-platform proofs!)
    const kbUser = keybase?.them;
    if (kbUser && kbUser.basics?.username) {
      const proofs: Array<{ type: string; nametag: string; url?: string }> = Array.isArray(kbUser.proofs_summary?.all)
        ? kbUser.proofs_summary.all.map((p: any) => ({
            type: p.proof_type,
            nametag: p.nametag,
            url: p.service_url,
          }))
        : [];
      const kbAvatar = kbUser.pictures?.primary?.url;
      if (kbAvatar && !avatarUrl) avatarUrl = kbAvatar;

      foundProfiles.push({
        platform: 'Keybase',
        url: `https://keybase.io/${kbUser.basics.username}`,
        full_name: kbUser.profile?.full_name,
        location: kbUser.profile?.location,
        bio: kbUser.profile?.bio,
        verified_proofs: proofs.slice(0, 12),
      });

      if (kbUser.profile?.full_name) addRel(EntityKind.PERSON, kbUser.profile.full_name, 'keybase_name', 0.9);
      for (const p of proofs.slice(0, 8)) {
        if (p.type === 'dns' || p.type === 'generic_web_site') {
          addRel(EntityKind.DOMAIN, p.nametag, 'keybase_verified_domain', 0.95);
        } else if (p.url && /^https?:\/\//i.test(p.url)) {
          addRel(EntityKind.URL, p.url, `keybase_verified_${p.type}`, 0.95);
        }
      }
    }

    // 2. Bluesky (AT Protocol)
    if (bsky && bsky.did) {
      if (bsky.avatar && !avatarUrl) avatarUrl = bsky.avatar;
      foundProfiles.push({
        platform: 'Bluesky',
        url: `https://bsky.app/profile/${bsky.handle}`,
        did: bsky.did,
        display_name: bsky.displayName,
        bio: bsky.description,
        followers: bsky.followersCount,
        posts: bsky.postsCount,
      });
      if (bsky.displayName && bsky.displayName !== username) {
        addRel(EntityKind.PERSON, bsky.displayName, 'bluesky_name', 0.75);
      }
    }

    // 3. GitHub
    if (github && github.login) {
      if (github.avatar_url && !avatarUrl) avatarUrl = github.avatar_url;
      foundProfiles.push({
        platform: 'GitHub',
        url: github.html_url,
        name: github.name,
        company: github.company,
        location: github.location,
        bio: github.bio,
        blog: github.blog,
        email: github.email,
        twitter: github.twitter_username,
        followers: github.followers,
        public_repos: github.public_repos,
        created_at: github.created_at,
      });
      if (github.name) addRel(EntityKind.PERSON, github.name, 'github_name', 0.85);
      if (github.email) addRel(EntityKind.EMAIL, github.email, 'github_public_email', 0.95);
      if (github.company) addRel(EntityKind.COMPANY, String(github.company).replace(/^@/, ''), 'github_company', 0.8);
      if (github.blog && /^https?:\/\//i.test(github.blog)) addRel(EntityKind.URL, github.blog, 'github_website', 0.85);
      if (github.twitter_username) {
        addRel(EntityKind.URL, `https://x.com/${github.twitter_username}`, 'github_twitter', 0.85);
      }
    }

    // 4. Reddit
    if (reddit?.data?.name) {
      const rd = reddit.data;
      const rdIcon = typeof rd.icon_img === 'string' ? rd.icon_img.split('?')[0] : undefined;
      if (rdIcon && !avatarUrl) avatarUrl = rdIcon;
      foundProfiles.push({
        platform: 'Reddit',
        url: `https://www.reddit.com/user/${rd.name}`,
        total_karma: rd.total_karma,
        created_utc: rd.created_utc ? new Date(rd.created_utc * 1000).toISOString().slice(0, 10) : undefined,
        verified_email: rd.has_verified_email,
      });
    }

    // 5. GitLab
    if (Array.isArray(gitlab) && gitlab[0]?.username) {
      const gl = gitlab[0];
      if (gl.avatar_url && !avatarUrl) avatarUrl = gl.avatar_url;
      foundProfiles.push({
        platform: 'GitLab',
        url: gl.web_url,
        name: gl.name,
        state: gl.state,
      });
      if (gl.name && gl.name !== username) addRel(EntityKind.PERSON, gl.name, 'gitlab_name', 0.8);
    }

    // 6. HackerNews
    if (hn && hn.id) {
      foundProfiles.push({
        platform: 'HackerNews',
        url: `https://news.ycombinator.com/user?id=${encodeURIComponent(hn.id)}`,
        karma: hn.karma,
        created: hn.created ? new Date(hn.created * 1000).toISOString().slice(0, 10) : undefined,
        about: typeof hn.about === 'string' ? hn.about.replace(/<[^>]+>/g, ' ').slice(0, 240) : undefined,
      });
    }

    // 7. Lichess
    if (lichess && lichess.id) {
      foundProfiles.push({
        platform: 'Lichess',
        url: lichess.url || `https://lichess.org/@/${lichess.username}`,
        country: lichess.profile?.country,
        location: lichess.profile?.location,
        real_name: [lichess.profile?.firstName, lichess.profile?.lastName].filter(Boolean).join(' ') || undefined,
      });
    }

    return {
      data: {
        username,
        platforms_found: foundProfiles.length,
        platforms: foundProfiles.map((p) => p.platform),
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
        profiles: foundProfiles,
      },
      relatedEntities,
      riskSignals: foundProfiles.length > 0
        ? [{
            type: 'socmint_profiles_found',
            severity: 'INFO' as const,
            score: 1,
            description: `Deep SOCMINT matched "${username}" on ${foundProfiles.length} platform(s): ${foundProfiles.map((p) => p.platform).join(', ')}`,
          }]
        : [],
    };
  }
}
