'use client';

import React, { useEffect, useState } from 'react';

const PLATFORM_BRANDS: Record<string, string> = {
  't.me': 'Telegram',
  'telegram.me': 'Telegram',
  'github.com': 'GitHub',
  'gist.github.com': 'GitHub Gist',
  'gitlab.com': 'GitLab',
  'hub.docker.com': 'Docker Hub',
  'tiktok.com': 'TikTok',
  'instagram.com': 'Instagram',
  'x.com': 'X',
  'twitter.com': 'X',
  'threads.net': 'Threads',
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'vk.com': 'VK',
  'ok.ru': 'OK.ru',
  'reddit.com': 'Reddit',
  'bsky.app': 'Bluesky',
  'keybase.io': 'Keybase',
  'steamcommunity.com': 'Steam',
  'twitch.tv': 'Twitch',
  'kick.com': 'Kick',
  'pinterest.com': 'Pinterest',
  'snapchat.com': 'Snapchat',
  'linkedin.com': 'LinkedIn',
  'facebook.com': 'Facebook',
  'mastodon.social': 'Mastodon',
  'linktr.ee': 'Linktree',
  'medium.com': 'Medium',
  'soundcloud.com': 'SoundCloud',
  'patreon.com': 'Patreon',
  'boosty.to': 'Boosty',
  'behance.net': 'Behance',
  'dribbble.com': 'Dribbble',
  'habr.com': 'Habr',
  'huggingface.co': 'HuggingFace',
  'kaggle.com': 'Kaggle',
  'replit.com': 'Replit',
  'roblox.com': 'Roblox',
  'chess.com': 'Chess.com',
  'lichess.org': 'Lichess',
  'npmjs.com': 'npm',
  'pypi.org': 'PyPI',
  'dev.to': 'Dev.to',
  'news.ycombinator.com': 'HackerNews',
  'codeberg.org': 'Codeberg',
  'bitbucket.org': 'Bitbucket',
  'codeforces.com': 'Codeforces',
  'gravatar.com': 'Gravatar',
  'hackerone.com': 'HackerOne',
  'tryhackme.com': 'TryHackMe',
  'sourceforge.net': 'SourceForge',
};

export interface SiteMeta {
  hostname: string;
  brand?: string;
  displayLabel: string;
}

export function extractSiteMeta(kind: string, rawValue: string): SiteMeta | null {
  const value = rawValue.trim();
  const isUrlLike = /^https?:\/\//i.test(value);
  if (!isUrlLike && kind !== 'URL' && kind !== 'SOCIAL_PROFILE' && kind !== 'DOMAIN') {
    return null;
  }

  let hostname = '';
  let displayLabel = value;

  try {
    const normalized = isUrlLike ? value : `https://${value}`;
    const u = new URL(normalized);
    if (!u.hostname || !u.hostname.includes('.')) return null;
    hostname = u.hostname.toLowerCase().replace(/^www\./, '');
    const pathClean = u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, '');
    displayLabel = `${hostname}${pathClean}`;
  } catch {
    return null;
  }

  const brand =
    PLATFORM_BRANDS[hostname] ??
    Object.entries(PLATFORM_BRANDS).find(([domain]) => hostname.endsWith(`.${domain}`))?.[1];

  return {
    hostname,
    brand,
    displayLabel,
  };
}

export function SiteFavicon({
  hostname,
  size = 16,
  className = '',
  fallback,
  loading = 'lazy',
}: {
  hostname: string;
  size?: number;
  className?: string;
  fallback?: React.ReactNode;
  loading?: 'lazy' | 'eager';
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [hostname]);

  if (failed || !hostname) {
    return <>{fallback ?? null}</>;
  }

  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`}
      alt=""
      width={size}
      height={size}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-[4px] bg-white/[0.08] object-contain p-[1px] ring-1 ring-white/10 ${className}`}
    />
  );
}
