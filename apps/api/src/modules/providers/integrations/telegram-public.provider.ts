import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'");
}

export class TelegramPublicProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'telegram-public',
    displayName: 'Telegram Deep OSINT (t.me + Fragment TON + Wayback + IOCs)',
    description: 'Inspect public Telegram profiles, channels & bots: entity type, Verified/SCAM flags, Fragment TON NFT status, Wayback history snapshots, forwarded-from networks, emails, phones & crypto wallets',
    supports: [EntityKind.USERNAME, EntityKind.SOCIAL_PROFILE],
    requiresApiKey: false,
    freeTier: 'Public t.me, Fragment.com & Wayback CDX (no API key)',
    homepage: 'https://t.me',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const handle = raw
      .replace(/^@/, '')
      .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:s\/)?/i, '')
      .split(/[/?#]/)[0]
      .trim();

    if (!handle || !/^[a-zA-Z0-9_]{3,64}$/.test(handle)) {
      return { data: { input: raw, found: false, note: 'Not a valid Telegram handle' } };
    }

    const ua = { 'User-Agent': 'Mozilla/5.0 (compatible; 0xDash-OSINT/1.0)' };

    const [previewRes, channelRes, fragmentRes, waybackRes] = await Promise.all([
      fetch(`https://t.me/${encodeURIComponent(handle)}`, { signal: AbortSignal.timeout(8_000), headers: ua }).catch(() => null),
      fetch(`https://t.me/s/${encodeURIComponent(handle)}`, { signal: AbortSignal.timeout(8_000), headers: ua }).catch(() => null),
      fetch(`https://fragment.com/username/${encodeURIComponent(handle.toLowerCase())}`, { signal: AbortSignal.timeout(7_000), headers: ua }).catch(() => null),
      fetch(
        `https://web.archive.org/cdx/search/cdx?url=t.me/${encodeURIComponent(handle)}&output=json&fl=timestamp,statuscode&collapse=timestamp:6&limit=10`,
        { signal: AbortSignal.timeout(6_000), headers: ua },
      ).catch(() => null),
    ]);

    const { readCappedText } = await import('./ssrf.util');
    const previewHtml = previewRes?.ok ? await readCappedText(previewRes, 50_000) : '';
    const channelHtml = channelRes?.ok ? await readCappedText(channelRes, 180_000) : '';
    const fragmentHtml = fragmentRes?.ok ? await readCappedText(fragmentRes, 60_000) : '';

    // Parse Wayback historical snapshots of t.me/<handle>
    let waybackSnapshots = 0;
    let waybackFirstSeen: string | undefined;
    let waybackLastSeen: string | undefined;
    if (waybackRes?.ok) {
      try {
        const rows = (await waybackRes.json()) as string[][];
        if (Array.isArray(rows) && rows.length > 1) {
          const dataRows = rows.slice(1);
          waybackSnapshots = dataRows.length;
          const fmt = (ts: string) => (ts.length >= 8 ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}` : ts);
          waybackFirstSeen = fmt(dataRows[0][0]);
          waybackLastSeen = fmt(dataRows[dataRows.length - 1][0]);
        }
      } catch {
        // ignore invalid CDX JSON
      }
    }

    // Parse Fragment.com TON NFT username status
    let fragmentStatus = 'unknown';
    let fragmentTonPrice: string | undefined;
    const fragmentWallets: string[] = [];
    if (fragmentHtml) {
      const statusMatch = fragmentHtml.match(/class="[^"]*tm-section-header-status[^"]*"[^>]*>([^<]+)</i);
      if (statusMatch) fragmentStatus = statusMatch[1].trim();
      else if (/Taken/i.test(fragmentHtml)) fragmentStatus = 'Taken';
      else if (/Available/i.test(fragmentHtml)) fragmentStatus = 'Available';
      else if (/Sold/i.test(fragmentHtml)) fragmentStatus = 'Sold (NFT)';
      else if (/On auction/i.test(fragmentHtml)) fragmentStatus = 'On Auction (NFT)';

      const priceMatch = fragmentHtml.match(/icon-ton[^>]*>([\d,]+(?:\.\d+)?)</i);
      if (priceMatch) fragmentTonPrice = `${priceMatch[1]} TON`;

      const tonMatches = fragmentHtml.match(/\b(?:EQ|UQ)[a-zA-Z0-9_-]{46}\b/g) ?? [];
      for (const w of Array.from(new Set(tonMatches)).slice(0, 3)) {
        fragmentWallets.push(w);
      }
    }

    const foundOnTelegram =
      previewHtml.includes('tgme_page_title') || channelHtml.includes('tgme_channel_info_header_title');

    if (!foundOnTelegram) {
      return {
        data: {
          handle: `@${handle}`,
          found: false,
          fragment_status: fragmentStatus,
          ...(fragmentTonPrice ? { fragment_price: fragmentTonPrice } : {}),
          wayback_snapshots: waybackSnapshots,
          ...(waybackFirstSeen ? { wayback_first_seen: waybackFirstSeen, wayback_last_seen: waybackLastSeen } : {}),
          osint_pivots: {
            fragment: `https://fragment.com/username/${handle.toLowerCase()}`,
            wayback: `https://web.archive.org/web/*/t.me/${handle}`,
            lyzem: `https://lyzem.com/search?q=${encodeURIComponent(handle)}`,
            google_dork: `https://www.google.com/search?q=${encodeURIComponent(`site:t.me "${handle}" OR "@${handle}"`)}`,
          },
          note: 'Public Telegram profile/channel not active (check Wayback snapshots or Fragment NFT status)',
        },
      };
    }

    const titleMatch =
      previewHtml.match(/<div class="tgme_page_title"[^>]*><span[^>]*>([^<]+)<\/span>/i) ||
      channelHtml.match(/<div class="tgme_channel_info_header_title"[^>]*><span[^>]*>([^<]+)<\/span>/i);
    const descMatch = previewHtml.match(/<div class="tgme_page_description"[^>]*>([\s\S]*?)<\/div>/i);
    const extraMatch = previewHtml.match(/<div class="tgme_page_extra"[^>]*>([^<]+)<\/div>/i);
    const avatarMatch = previewHtml.match(/<img class="tgme_page_photo_image"[^>]+src="([^"]+)"/i);

    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].trim()) : handle;
    const description = descMatch
      ? decodeHtmlEntities(descMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 400)
      : undefined;
    const membersOrStatus = extraMatch ? extraMatch[1].trim() : undefined;
    const avatarUrl = avatarMatch ? avatarMatch[1] : undefined;

    // Detect entity type & official Telegram flags
    const isVerified = /verified-icon|tgme_page_verified/i.test(previewHtml) || /verified-icon/i.test(channelHtml);
    const isScam = /tgme_page_scam|scam-badge/i.test(previewHtml);
    const isFake = /tgme_page_fake|fake-badge/i.test(previewHtml);
    let accountType: 'CHANNEL' | 'GROUP' | 'BOT' | 'USER' = 'USER';
    if (/bot$/i.test(handle) || /Send Message.*bot/i.test(previewHtml)) {
      accountType = 'BOT';
    } else if (/subscribers/i.test(membersOrStatus || '') || channelHtml.includes('tgme_channel_info_header_title')) {
      accountType = 'CHANNEL';
    } else if (/members/i.test(membersOrStatus || '')) {
      accountType = 'GROUP';
    }

    // Extract forwarded-from channels (amplification / admin network)
    const forwardedFrom = Array.from(
      new Set(
        Array.from(
          channelHtml.matchAll(/tgme_widget_message_forwarded_from_name"[^>]*href="https:\/\/t\.me\/([a-zA-Z0-9_]{4,32})/gi),
        )
          .map((m) => m[1].toLowerCase())
          .filter((h) => h !== handle.toLowerCase()),
      ),
    ).slice(0, 8);

    // Extract visible post timestamps from t.me/s/
    const postDates = Array.from(
      channelHtml.matchAll(/<time[^>]+datetime="([^"]+)"/gi),
    ).map((m) => m[1].slice(0, 10));

    // Extract mentions, external links, emails, phones & crypto wallets (BTC/ETH/TRON/TON)
    const corpus = `${description || ''}\n${channelHtml}`;
    const mentions = Array.from(
      new Set(
        (corpus.match(/@([a-zA-Z0-9_]{4,32})\b/g) ?? [])
          .map((m) => m.slice(1).toLowerCase())
          .filter((m) => m !== handle.toLowerCase()),
      ),
    ).slice(0, 12);

    const externalUrls = Array.from(
      new Set(
        (corpus.match(/https?:\/\/(?!(?:t\.me|telegram\.org|cdn\d*\.telesco\.pe|telegram\.me|w3\.org))[^\s"'<>)]+/gi) ?? []),
      ),
    ).slice(0, 10);

    const emails = Array.from(
      new Set(
        (corpus.match(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g) ?? [])
          .map((e) => e.toLowerCase())
          .filter((e) => !e.endsWith('@telegram.org')),
      ),
    ).slice(0, 6);

    const phones = Array.from(
      new Set(
        (description || '').match(/\+\d[\d\s\-()]{7,18}\d/g)?.map((p) => `+${p.replace(/\D/g, '')}`).filter((p) => p.length >= 10 && p.length <= 16) ?? [],
      ),
    ).slice(0, 4);

    const wallets = Array.from(
      new Set([
        ...(corpus.match(/\b(?:bc1[a-zA-HJ-NP-Z0-9]{25,62}|0x[a-fA-F0-9]{40}|T[1-9A-HJ-NP-Za-km-z]{33}|(?:EQ|UQ)[a-zA-Z0-9_-]{46})\b/g) ?? []),
        ...fragmentWallets,
      ]),
    ).slice(0, 8);

    const relatedEntities: NonNullable<ProviderRunResult<any>['relatedEntities']> = [
      ...forwardedFrom.slice(0, 5).map((h) => ({ kind: EntityKind.USERNAME, value: h, relation: 'tg_forwarded_from', confidence: 0.9 })),
      ...mentions.slice(0, 5).map((m) => ({ kind: EntityKind.USERNAME, value: m, relation: 'tg_mentions', confidence: 0.85 })),
      ...emails.slice(0, 4).map((e) => ({ kind: EntityKind.EMAIL, value: e, relation: 'tg_posted_email', confidence: 0.9 })),
      ...phones.slice(0, 3).map((p) => ({ kind: EntityKind.PHONE, value: p, relation: 'tg_posted_phone', confidence: 0.85 })),
      ...wallets.slice(0, 5).map((w) => ({
        kind: EntityKind.CRYPTO_WALLET,
        value: w,
        relation: fragmentWallets.includes(w) ? 'tg_fragment_ton_wallet' : 'tg_posted_wallet',
        confidence: 0.9,
      })),
      ...externalUrls.slice(0, 4).map((u) => ({ kind: EntityKind.URL, value: u, relation: 'tg_linked_url', confidence: 0.85 })),
    ];

    const riskSignals: Array<{ type: string; severity: 'INFO' | 'MEDIUM' | 'HIGH'; score: number; description: string }> = [];
    if (isScam || isFake) {
      riskSignals.push({
        type: 'telegram_official_scam_flag',
        severity: 'HIGH',
        score: 9,
        description: `Telegram marked @${handle} with an official ${isScam ? 'SCAM' : 'FAKE'} warning`,
      });
    }
    if (wallets.length > 0) {
      riskSignals.push({
        type: 'telegram_crypto_posted',
        severity: 'INFO',
        score: 2,
        description: `Telegram @${handle} linked to ${wallets.length} crypto wallet(s) (posts/Fragment)`,
      });
    }

    return {
      data: {
        handle: `@${handle}`,
        url: `https://t.me/${handle}`,
        found: true,
        account_type: accountType,
        title,
        verified: isVerified,
        scam_flag: isScam,
        fake_flag: isFake,
        members_or_status: membersOrStatus,
        description,
        avatar_url: avatarUrl,
        fragment_status: fragmentStatus,
        ...(fragmentTonPrice ? { fragment_price: fragmentTonPrice } : {}),
        wayback_snapshots: waybackSnapshots,
        ...(waybackFirstSeen ? { wayback_first_seen: waybackFirstSeen, wayback_last_seen: waybackLastSeen } : {}),
        ...(postDates.length > 0 ? { visible_posts_count: postDates.length, oldest_visible_post: postDates[0], newest_visible_post: postDates[postDates.length - 1] } : {}),
        ...(forwardedFrom.length > 0 ? { forwarded_from: forwardedFrom.map((h) => `@${h}`) } : {}),
        mentioned_handles: mentions.map((m) => `@${m}`),
        ...(emails.length > 0 ? { posted_emails: emails } : {}),
        ...(phones.length > 0 ? { posted_phones: phones } : {}),
        posted_wallets: wallets,
        external_urls: externalUrls,
        osint_pivots: {
          tgstat: `https://tgstat.com/channel/@${handle}`,
          telemetr: `https://telemetr.io/en/channels?channel=${encodeURIComponent(handle)}`,
          lyzem: `https://lyzem.com/search?q=${encodeURIComponent(handle)}`,
          fragment: `https://fragment.com/username/${handle.toLowerCase()}`,
          wayback: `https://web.archive.org/web/*/t.me/${handle}`,
          google_dork: `https://www.google.com/search?q=${encodeURIComponent(`site:t.me "${handle}" OR "@${handle}"`)}`,
        },
      },
      relatedEntities,
      riskSignals,
    };
  }
}
