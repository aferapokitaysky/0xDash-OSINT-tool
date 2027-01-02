'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  ExternalLink,
  GitBranch,
  Globe,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Radar,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { GraphNode } from '@/lib/api';
import { CryptoLogo, CryptoNetworkPill, resolveNodeCryptoNetworks } from './crypto-badge';
import { GeminiStarIcon } from './ai-analyst-modal';
import { SiteFavicon, extractSiteMeta } from './site-favicon';
import { flattenEntries } from './whiteboard-geometry';
import { extractEntityIntel, shortProviderName, type IntelTone } from './osint-result-summary';
import { extractTechStackFromResults } from './tech-stack-data';
import { TechStackGrid } from './tech-stack-badge';
import { cn, safeAppOrHttpUrl, safeHttpUrl } from '@/lib/utils';
import { GlassSelect } from '@/components/ui/primitives';

function drawerChipClasses(tone: IntelTone): string {
  switch (tone) {
    case 'rose':
      return 'border-rose-500/25 bg-rose-500/10 text-rose-300';
    case 'emerald':
      return 'border-white/[0.09] bg-white/[0.045] text-emerald-300';
    case 'amber':
      return 'border-white/[0.09] bg-white/[0.045] text-amber-200';
    default:
      return 'border-white/[0.08] bg-white/[0.045] text-zinc-200';
  }
}

function severityBadgeClasses(severity: string): string {
  const s = severity.toUpperCase();
  if (s === 'CRITICAL' || s === 'HIGH') return 'border-rose-500/30 bg-rose-500/12 text-rose-300';
  if (s === 'MEDIUM') return 'border-amber-500/30 bg-amber-500/12 text-amber-300';
  if (s === 'LOW') return 'border-white/12 bg-white/[0.06] text-zinc-300';
  return 'border-white/[0.08] bg-white/[0.04] text-zinc-400';
}

export function EntityInspectorDrawer({
  node,
  investigationId,
  allNodes,
  allEdges,
  isAiCreated,
  isTracked,
  confidence,
  isEnriching,
  onSelectNode,
  onEnrich,
  onPivot,
  onOpenPlaybook,
  onOpenCryptoTrace,
  onPinToAi,
  onAddUrlToBoard,
  onUpdateEntity,
  onCopy,
  onClose,
}: {
  node: GraphNode;
  investigationId: string;
  allNodes: GraphNode[];
  allEdges: Array<{ id: string; source: string; target: string; label?: string; manual?: boolean }>;
  isAiCreated: boolean;
  isTracked: boolean;
  confidence?: number;
  isEnriching: boolean;
  onSelectNode: (nodeId: string) => void;
  onEnrich: (nodeId: string) => void;
  onPivot: (nodeId: string) => void;
  onOpenPlaybook: (node: GraphNode) => void;
  onOpenCryptoTrace: (node: GraphNode) => void;
  onPinToAi: (node: GraphNode) => void;
  onAddUrlToBoard?: (url: string, parentId: string) => void;
  onUpdateEntity?: (id: string, patch: { value?: string; kind?: string; notes?: string | null }) => Promise<void>;
  onCopy: (text: string, label?: string) => void;
  onClose: () => void;
}) {
  const isSocialTarget =
    node.kind === 'USERNAME' ||
    node.kind === 'SOCIAL_PROFILE' ||
    node.kind === 'PERSON' ||
    node.kind === 'PHONE';
  const siteMeta = useMemo(() => extractSiteMeta(node.kind, node.label), [node.kind, node.label]);

  const socialFeed = useMemo(() => {
    const resList = node.results ?? [];
    const usernameRes = resList.find((r) => r.provider === 'username-osint' && r.status === 'OK');
    const deepRes = resList.find((r) => r.provider === 'social-profiles-deep' && r.status === 'OK');
    const personRes = resList.find((r) => r.provider === 'person-public-intel' && r.status === 'OK');
    const phoneRes = resList.find((r) => r.provider === 'phone-intel' && r.status === 'OK');
    const uData = (usernameRes?.data ?? {}) as Record<string, unknown>;
    const dData = (deepRes?.data ?? {}) as Record<string, unknown>;
    const pData = (personRes?.data ?? {}) as Record<string, unknown>;
    const phData = (phoneRes?.data ?? {}) as Record<string, unknown>;

    const wikipedia = pData.wikipedia && typeof pData.wikipedia === 'object'
      ? pData.wikipedia as Record<string, unknown> : {};
    const profiles: Array<{
      platform: string;
      url: string;
      hostname: string;
      name?: string;
      bio?: string;
      followers?: number | string;
      category?: string;
    }> = [];
    const seenUrls = new Set<string>();
    const rawProfiles = [
      ...(Array.isArray(uData.details) ? uData.details : []),
      ...(Array.isArray(dData.profiles) ? dData.profiles : []),
      ...(Array.isArray(phData.profiles) ? phData.profiles : []),
      ...(Array.isArray(pData.github_profiles)
        ? pData.github_profiles.map((entry: unknown) => {
            const g = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {};
            return { platform: 'GitHub', url: g.url, name: g.username, category: 'dev' };
          })
        : []),
      ...(Array.isArray(pData.orcid_profiles)
        ? pData.orcid_profiles.map((entry: unknown) => {
            const o = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {};
            return {
              platform: 'ORCID', url: o.url, name: o.name || o.credit_name,
              bio: Array.isArray(o.institutions) ? o.institutions.filter((value): value is string => typeof value === 'string').join(', ') : undefined,
              category: 'academic',
            };
          })
        : []),
      ...(wikipedia.url
        ? [{ platform: 'Wikipedia', url: wikipedia.url, name: wikipedia.title, bio: wikipedia.extract, category: 'bio' }]
        : []),
    ];
    for (const entry of rawProfiles) {
      const p: Record<string, unknown> = entry && typeof entry === 'object' ? entry : {};
      if (typeof p.url !== 'string') continue;
      const safe = safeHttpUrl(p.url);
      if (!safe) continue;
      const key = safe.replace(/\/+$/, '').toLowerCase();
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      let hostname = '';
      try {
        hostname = new URL(safe).hostname.replace(/^www\./, '');
      } catch {
        hostname = '';
      }
      profiles.push({
        platform: String(p.platform || hostname || 'Profile'),
        url: safe,
        hostname,
        name: typeof p.name === 'string' ? p.name : typeof p.display_name === 'string' ? p.display_name : typeof p.full_name === 'string' ? p.full_name : undefined,
        bio: typeof p.bio === 'string' ? p.bio : undefined,
        followers: typeof p.followers === 'number' || typeof p.followers === 'string' ? p.followers : undefined,
        category: typeof p.category === 'string' ? p.category : undefined,
      });
    }

    const webMentions: Array<{
      title: string;
      url: string;
      domain: string;
      snippet: string;
      source?: string;
    }> = [];
    const rawMentions = [
      ...(Array.isArray(uData.web_mentions) ? uData.web_mentions : []),
      ...(Array.isArray(pData.web_mentions) ? pData.web_mentions : []),
      ...(Array.isArray(phData.web_mentions) ? phData.web_mentions : []),
    ];
    for (const entry of rawMentions) {
      const m: Record<string, unknown> = entry && typeof entry === 'object' ? entry : {};
      const safe = typeof m?.url === 'string' ? safeHttpUrl(m.url) : null;
      if (!safe || !m?.title) continue;
      webMentions.push({
        title: String(m.title),
        url: safe,
        domain: String(m.domain || ''),
        snippet: String(m.snippet || ''),
        source: typeof m.source === 'string' ? m.source : undefined,
      });
    }

    const handle = String(uData.username || node.label.trim().replace(/^@/, ''));
    const rawDorks = Array.isArray(uData.google_dorks)
      ? uData.google_dorks
      : Array.isArray(pData.google_dorks)
        ? pData.google_dorks
        : Array.isArray(phData.google_dorks)
          ? phData.google_dorks
          : null;
    const googleDorks: Array<{ label: string; url: string }> = rawDorks
      ? rawDorks
          .map((entry: unknown) => {
            const d = entry && typeof entry === 'object' ? entry as Record<string, unknown> : {};
            return { label: typeof d.label === 'string' && d.label ? d.label : 'Google', url: typeof d.url === 'string' ? safeHttpUrl(d.url) : null };
          })
          .filter((d: { label: string; url: string | null }): d is { label: string; url: string } => Boolean(d.url))
      : isSocialTarget
        ? [
            { label: `Google: "${handle}"`, url: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}"`)}` },
            { label: 'Соцсети (TT / IG / TG / X / VK)', url: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}" (site:tiktok.com OR site:instagram.com OR site:t.me OR site:x.com OR site:vk.com)`)}` },
            { label: 'Утечки и Pastebin', url: `https://www.google.com/search?q=${encodeURIComponent(`"${handle}" (site:pastebin.com OR site:github.com OR "leak" OR "breach")`)}` },
          ]
        : [];

    const avatarCandidate = uData.avatar_url || dData.avatar_url || pData.avatar_url || phData.avatar_url;
    const avatarUrl = typeof avatarCandidate === 'string' ? safeHttpUrl(avatarCandidate) : null;
    const names = Array.from(new Set([...(Array.isArray(uData.discovered_names) ? uData.discovered_names : []), ...(typeof pData.transliterated_name === 'string' ? [pData.transliterated_name] : [])].filter((x): x is string => typeof x === 'string')));
    const emails = Array.from(new Set([...(Array.isArray(uData.discovered_emails) ? uData.discovered_emails : []), ...(Array.isArray(phData.discovered_emails) ? phData.discovered_emails : [])].filter((x): x is string => typeof x === 'string')));
    const locations = Array.from(new Set([...(Array.isArray(uData.discovered_locations) ? uData.discovered_locations : []), ...(typeof phData.country === 'string' && phData.country !== 'Unknown' ? [phData.country] : [])].filter((x): x is string => typeof x === 'string')));
    const identityConfidence = typeof uData.identity_confidence === 'number' ? uData.identity_confidence : null;
    const verifiedCorrelations: Array<{ signal: string; value: string; platforms: string[] }> = Array.isArray(uData.verified_correlations)
      ? uData.verified_correlations
      : [];
    const suggestedHandles: string[] = Array.from(
      new Set([
        ...(Array.isArray(pData.candidate_handles) ? pData.candidate_handles : []),
        ...(Array.isArray(uData.handle_variants) ? uData.handle_variants : []),
        ...(Array.isArray(uData.bio_alt_handles) ? uData.bio_alt_handles : []),
        ...(Array.isArray(phData.discovered_usernames) ? phData.discovered_usernames : []),
      ].filter((x): x is string => typeof x === 'string')),
    ).slice(0, 10);

    const messengers: Array<{
      platform: string;
      domain: string;
      status: string;
      url: string;
      note: string;
    }> = [];
    if (Array.isArray(phData.messengers)) {
      for (const entry of phData.messengers) {
        const m = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
        const safeUrl = typeof m.url === 'string' ? safeAppOrHttpUrl(m.url) : null;
        if (!safeUrl) continue;
        messengers.push({
          platform: String(m.platform || 'Messenger'),
          domain: String(m.domain || ''),
          status: String(m.status || 'CHECK_DIRECT'),
          url: safeUrl,
          note: String(m.note || ''),
        });
      }
    }

    return {
      hasData: isSocialTarget || profiles.length > 0 || webMentions.length > 0 || messengers.length > 0,
      handle,
      avatarUrl,
      names,
      emails,
      locations,
      profiles,
      webMentions,
      googleDorks,
      messengers,
      identityConfidence,
      verifiedCorrelations,
      suggestedHandles,
    };
  }, [node.results, node.label, isSocialTarget]);

  const [tab, setTab] = useState<'feed' | 'overview' | 'providers' | 'findings'>(
    socialFeed.hasData ? 'feed' : 'overview',
  );
  const [addedUrls, setAddedUrls] = useState<Record<string, boolean>>({});
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({});
  const [rawProviders, setRawProviders] = useState<Record<string, boolean>>({});
  const [copiedMain, setCopiedMain] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [editValue, setEditValue] = useState(node.label);
  const [editKind, setEditKind] = useState<string>(node.kind);
  const [savingHeader, setSavingHeader] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(node.notes ?? '');
  const [savingNotes, setSavingNotes] = useState(false);

  const EDITABLE_KINDS = [
    ['PERSON', 'Персона (PERSON)'],
    ['USERNAME', 'Никнейм (USERNAME)'],
    ['EMAIL', 'Email (EMAIL)'],
    ['PHONE', 'Телефон (PHONE)'],
    ['DOMAIN', 'Домен (DOMAIN)'],
    ['IP', 'IP-адрес (IP)'],
    ['URL', 'Ссылка (URL)'],
    ['CRYPTO_WALLET', 'Кошелёк (WALLET)'],
    ['COMPANY', 'Компания (COMPANY)'],
    ['SOCIAL_PROFILE', 'Профиль (SOCIAL)'],
    ['HASH', 'Хеш (HASH)'],
    ['ASN', 'ASN (ASN)'],
  ] as const;

  async function saveHeaderEdit() {
    if (!onUpdateEntity) return;
    const trimmed = editValue.trim();
    if (!trimmed) {
      setEditError('Значение не может быть пустым');
      return;
    }
    setSavingHeader(true);
    setEditError(null);
    try {
      await onUpdateEntity(node.id, { value: trimmed, kind: editKind });
      setEditingHeader(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Не удалось сохранить изменения');
    } finally {
      setSavingHeader(false);
    }
  }

  async function saveNotesEdit() {
    if (!onUpdateEntity) return;
    setSavingNotes(true);
    setEditError(null);
    try {
      await onUpdateEntity(node.id, { notes: notesDraft.trim() || null });
      setEditingNotes(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Не удалось сохранить заметку');
    } finally {
      setSavingNotes(false);
    }
  }

  const isCrypto = node.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(node.label);
  const cryptoNet = useMemo(
    () => (isCrypto ? resolveNodeCryptoNetworks(node.label, node.results).primary : null),
    [isCrypto, node.label, node.results],
  );
  const intelSummary = useMemo(() => extractEntityIntel(node.results ?? []), [node.results]);
  const techStack = useMemo(() => extractTechStackFromResults(node.results ?? []), [node.results]);

  const externalQuickLinks = useMemo(() => {
    const v = node.label.trim();
    const enc = encodeURIComponent(v);
    if (isCrypto) {
      if (/^0x[a-fA-F0-9]{40}$/.test(v)) {
        return [
          { label: 'Etherscan', href: `https://etherscan.io/address/${v}`, host: 'etherscan.io' },
          { label: 'DeBank', href: `https://debank.com/profile/${v}`, host: 'debank.com' },
          { label: 'Arkham', href: `https://platform.arkhamintelligence.com/explorer/address/${v}`, host: 'arkhamintelligence.com' },
        ];
      }
      if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v)) {
        return [{ label: 'Tronscan', href: `https://tronscan.org/#/address/${v}`, host: 'tronscan.org' }];
      }
      return [{ label: 'Blockchair', href: `https://blockchair.com/search?q=${enc}`, host: 'blockchair.com' }];
    }
    if (node.kind === 'IP') {
      return [
        { label: 'Shodan', href: `https://www.shodan.io/host/${enc}`, host: 'shodan.io' },
        { label: 'AbuseIPDB', href: `https://www.abuseipdb.com/check/${enc}`, host: 'abuseipdb.com' },
        { label: 'VirusTotal', href: `https://www.virustotal.com/gui/ip-address/${enc}`, host: 'virustotal.com' },
      ];
    }
    if (node.kind === 'DOMAIN' || node.kind === 'URL') {
      const host = v.replace(/^https?:\/\//i, '').split('/')[0];
      return [
        { label: 'URLScan', href: `https://urlscan.io/search/#${encodeURIComponent(host)}`, host: 'urlscan.io' },
        { label: 'crt.sh', href: `https://crt.sh/?q=${encodeURIComponent(host)}`, host: 'crt.sh' },
        { label: 'VirusTotal', href: `https://www.virustotal.com/gui/domain/${encodeURIComponent(host)}`, host: 'virustotal.com' },
      ];
    }
    return [];
  }, [isCrypto, node.kind, node.label]);

  const nodeById = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);

  const neighbors = useMemo(() => {
    const list: Array<{ peer: GraphNode; relation: string; direction: 'out' | 'in' }> = [];
    const seen = new Set<string>();
    for (const e of allEdges) {
      if (e.source === node.id && nodeById.has(e.target)) {
        const peer = nodeById.get(e.target)!;
        const key = `out:${peer.id}:${e.label ?? ''}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({ peer, relation: e.label || 'linked', direction: 'out' });
        }
      } else if (e.target === node.id && nodeById.has(e.source)) {
        const peer = nodeById.get(e.source)!;
        const key = `in:${peer.id}:${e.label ?? ''}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({ peer, relation: e.label || 'linked', direction: 'in' });
        }
      }
    }
    return list;
  }, [allEdges, node.id, nodeById]);

  const results = node.results ?? [];
  const findings = node.findings ?? [];

  function copyMainValue() {
    onCopy(node.label);
    setCopiedMain(true);
    window.setTimeout(() => setCopiedMain(false), 1500);
  }

  return (
    <aside
      aria-label="Просмотр карточки"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className={cn(
        'wb-card animate-fade-up absolute bottom-20 right-[72px] top-14 z-40 flex max-w-[calc(100%-5.5rem)] flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#131318]/98 shadow-[0_24px_80px_rgba(0,0,0,0.88)] backdrop-blur-xl select-text',
        socialFeed.hasData ? 'w-[540px]' : 'w-[420px]',
      )}
    >
      {/* Header */}
      <div className="border-b border-white/[0.08] px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {cryptoNet && <CryptoLogo network={cryptoNet.id} size={16} />}
            {!cryptoNet && siteMeta && <SiteFavicon hostname={siteMeta.hostname} size={16} />}
            <span className="rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#bacaee]">
              {siteMeta?.brand ? siteMeta.brand : node.kind === 'CRYPTO_WALLET' ? 'WALLET' : node.kind}
            </span>
            {isCrypto && <CryptoNetworkPill value={node.label} results={node.results} />}
            {isAiCreated && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-zinc-200">
                <GeminiStarIcon className="h-2.5 w-2.5" />
                AI
              </span>
            )}
            {isTracked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                TRACK
              </span>
            )}
            {confidence !== undefined && (
              <span className="rounded-md bg-[#6c8cd5]/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#98aee2]">
                {confidence}%
              </span>
            )}
            {(node.riskScore ?? 0) > 0 && (
              <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                Риск {node.riskScore?.toFixed(0)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Закрыть панель (Esc)"
            className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Full untruncated entity value + inline edit & copy */}
        {editingHeader ? (
          <div className="mt-2.5 space-y-2 rounded-xl border border-[#6c8cd5]/45 bg-[#0f0f13] p-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[140px_1fr]">
              <GlassSelect
                value={editKind}
                onChange={setEditKind}
                ariaLabel="Тип сущности"
                compact
                options={EDITABLE_KINDS.map(([value, label]) => ({ value, label }))}
              />
              <input
                type="text"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void saveHeaderEdit();
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setEditingHeader(false);
                    setEditValue(node.label);
                    setEditKind(node.kind);
                    setEditError(null);
                  }
                }}
                autoFocus
                placeholder="Значение индикатора..."
                className="w-full rounded-lg border border-white/[0.1] bg-[#17171d] px-2.5 py-1.5 font-mono text-[12px] text-white outline-none focus:border-[#6c8cd5]"
              />
            </div>
            {editError && <p className="text-[11px] text-rose-300">{editError}</p>}
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditingHeader(false);
                  setEditValue(node.label);
                  setEditKind(node.kind);
                  setEditError(null);
                }}
                className="rounded-lg border border-white/[0.08] px-2.5 py-1 text-[11px] text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={savingHeader}
                onClick={() => void saveHeaderEdit()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#5c7ec9] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#6d8fd9] disabled:opacity-50"
              >
                {savingHeader && <Loader2 className="h-3 w-3 animate-spin" />}
                Сохранить
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#0f0f13] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">Полное значение</span>
              <div className="flex shrink-0 items-center gap-1">
              {onUpdateEntity && (
                <button
                  type="button"
                  onClick={() => {
                    setEditValue(node.label);
                    setEditKind(node.kind);
                    setEditError(null);
                    setEditingHeader(true);
                  }}
                  title="Редактировать значение и тип карточки"
                  aria-label="Редактировать значение и тип карточки"
                  className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={copyMainValue}
                title="Скопировать полное значение"
                aria-label={copiedMain ? 'Значение скопировано' : 'Скопировать полное значение'}
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
              >
                {copiedMain ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              </div>
            </div>
            <p className="mt-1 break-words [word-break:normal] [overflow-wrap:anywhere] font-mono text-[13px] font-semibold leading-5 text-white">{node.label}</p>
          </div>
        )}

        {/* Quick Actions — strict monochrome surfaces + single primary accent + instant hover hint */}
        <div
          className="mt-3 space-y-1.5"

        >
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={isEnriching}
              onClick={() => onEnrich(node.id)}

              title="Запустить активные OSINT-провайдеры и обновить данные по объекту"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#5c7ec9] px-3 py-2 text-[11.5px] font-semibold text-white transition hover:bg-[#6d8fd9] disabled:opacity-50"
            >
              {isEnriching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Проверить
            </button>
            {isCrypto ? (
              <button
                type="button"
                onClick={() => onOpenCryptoTrace(node)}

                title="Граф переводов (1–3 хопа), поиск бирж/миксеров и трекинг кошелька"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-[11.5px] font-medium text-zinc-100 transition hover:border-white/[0.18] hover:bg-white/[0.08]"
              >
                <Radar className="h-3.5 w-3.5 text-emerald-400" /> Трек / Потоки
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onPivot(node.id)}

                title="Автоматически извлечь связанные сущности из отчётов на граф"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-3 py-2 text-[11.5px] font-medium text-zinc-100 transition hover:border-white/[0.18] hover:bg-white/[0.08]"
              >
                <Zap className="h-3.5 w-3.5 text-amber-400" /> Pivot
              </button>
            )}
          </div>

          <div className={cn('grid gap-1.5', isCrypto ? 'grid-cols-4' : 'grid-cols-3')}>
            {isCrypto && (
              <button
                type="button"
                onClick={() => onPivot(node.id)}

                title="Pivot: автоматически вытащить контрагентов и связи из отчётов на доску"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
              >
                <Zap className="h-3 w-3 text-amber-400" /> Pivot
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenPlaybook(node)}

              title="Запустить пошаговый OSINT-сценарий (плейбук) для глубокого анализа"
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
            >
              <GitBranch className="h-3 w-3 text-zinc-400" /> Плейбук
            </button>
            <button
              type="button"
              onClick={() => onPinToAi(node)}

              title="Закрепить объект в контексте AI-ассистента Gemini для расследования"
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
            >
              <GeminiStarIcon className="h-3 w-3" /> В AI
            </button>
            <Link
              href={`/entities/${node.id}?investigation=${encodeURIComponent(investigationId)}`}

              title="Открыть полную страницу-досье сущности с историей и отчётами"
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
            >
              Досье <ExternalLink className="h-3 w-3 text-zinc-500" />
            </Link>
          </div>

        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-flow-col auto-cols-fr gap-1 border-b border-white/[0.07] bg-[#16161c] px-3 py-1.5 text-xs">
        {(
          [
            ...(socialFeed.hasData
              ? ([['feed', `Лента (${socialFeed.profiles.length + socialFeed.webMentions.length})`, 'Найденные соцсети и упоминания в сети']] as const)
              : []),
            ['overview', 'Обзор', 'Умная выжимка, быстрые ссылки и связи на доске'],
            ['providers', `Отчёты (${results.length})`, 'Детальные ответы всех OSINT-провайдеров'],
            ['findings', `Находки (${findings.length})`, 'Сигналы риска и аномалии'],
          ] as const
        ).map(([k, lbl, tip]) => (
          <button
            key={k}
            type="button"
            title={tip}
            onClick={() => setTab(k)}
            className={cn(
              'rounded-lg px-2 py-1.5 text-[11px] font-medium transition text-center',
              tab === k
                ? 'bg-white/[0.1] text-white'
                : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200',
            )}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="wb-scroll flex-1 overflow-y-auto p-4 space-y-4">
        {tab === 'feed' && (
          <div className="space-y-4">
            {/* Profile Hero Banner */}
            <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
              {socialFeed.avatarUrl ? (
                <img
                  src={socialFeed.avatarUrl}
                  alt={socialFeed.handle}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-white/15 object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#6c8cd5]/25 bg-[#6c8cd5]/10 text-[#bacaee]">
                  {node.kind === 'PHONE' ? <span className="text-xs font-semibold">№</span> : <span className="font-mono text-xs font-semibold">{socialFeed.handle.slice(0, 2).toUpperCase()}</span>}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 break-all font-mono text-sm font-semibold text-white">{node.kind === 'USERNAME' ? '@' : ''}{socialFeed.handle}</span>
                  <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] text-zinc-400">
                    {socialFeed.profiles.length} профилей
                  </span>
                  {socialFeed.webMentions.length > 0 && (
                    <span className="rounded-full bg-[#6c8cd5]/20 px-2 py-0.5 font-mono text-[10px] text-[#bacaee]">
                      {socialFeed.webMentions.length} в поиске
                    </span>
                  )}
                </div>
                {(socialFeed.names.length > 0 || socialFeed.locations.length > 0 || socialFeed.emails.length > 0) && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {socialFeed.names.slice(0, 3).map((nm) => (
                      <span key={nm} className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-200">{nm}</span>
                    ))}
                    {socialFeed.locations.slice(0, 2).map((loc) => (
                      <span key={loc} className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-400">{loc}</span>
                    ))}
                    {socialFeed.emails.slice(0, 2).map((em) => (
                      <span key={em} className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">{em}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Cross-platform Identity Correlations & Suggested Handles */}
            {(socialFeed.identityConfidence !== null || socialFeed.verifiedCorrelations.length > 0) && (
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                    Кросс-платформенные совпадения
                  </span>
                  {socialFeed.identityConfidence !== null && (
                    <span className="rounded-md border border-white/[0.09] bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                      Уверенность {socialFeed.identityConfidence}%
                    </span>
                  )}
                </div>
                {socialFeed.verifiedCorrelations.length > 0 && (
                  <div className="space-y-1">
                    {socialFeed.verifiedCorrelations.map((c, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-zinc-200">
                          <span className="text-zinc-500">{c.signal}:</span> {c.value}
                        </span>
                        <span className="shrink-0 font-mono text-[9.5px] text-zinc-400">
                          {c.platforms.join(' · ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {socialFeed.suggestedHandles.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                  Вероятные ники и альт-аккаунты
                </div>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-1">
                  {socialFeed.suggestedHandles.map((cand) => (
                    <button
                      key={cand}
                      type="button"
                      onClick={() => {
                        if (onAddUrlToBoard) {
                          onAddUrlToBoard(`@${cand}`, node.id);
                          setAddedUrls((prev) => ({ ...prev, [`@${cand}`]: true }));
                        } else {
                          onCopy(cand, 'Никнейм');
                        }
                      }}
                      title={onAddUrlToBoard ? `Добавить @${cand} на доску для проверки` : `Скопировать ${cand}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 font-mono text-[10.5px] text-zinc-200 transition hover:border-white/[0.18] hover:bg-white/[0.08] hover:text-white"
                    >
                      {addedUrls[`@${cand}`] ? <Check className="h-2.5 w-2.5 text-emerald-400" /> : <Plus className="h-2.5 w-2.5 text-zinc-500" />}
                      <span>@{cand}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 1-Click Google Dorks */}
            {socialFeed.googleDorks.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                  <Search className="h-3 w-3 text-[#8cb0f8]" /> Поиск в Google
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {socialFeed.googleDorks.map((dork) => (
                    <a
                      key={dork.label}
                      href={dork.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-[11px] text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6c8cd5]"
                    >
                      <SiteFavicon hostname="google.com" size={13} />
                      <span className="min-w-0 flex-1 leading-snug">{dork.label}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-zinc-500" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Phone Messengers Directory (Telegram / WhatsApp / Viber / Signal / Skype) */}
            {socialFeed.messengers.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                  <Sparkles className="h-3 w-3 text-[#8cb0f8]" /> Мессенджеры ({socialFeed.messengers.length})
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {socialFeed.messengers.map((m) => {
                    const isFound = m.status === 'FOUND';
                    const isMentioned = m.status === 'MENTIONED';
                    const isLocalApp = /^viber:\/\//i.test(m.url) || m.status === 'LOCAL_APP';
                    return (
                      <div
                        key={m.platform}
                        className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                          isFound
                            ? 'border-emerald-500/35 bg-emerald-500/10 hover:border-emerald-400/60'
                            : isMentioned
                              ? 'border-sky-500/30 bg-sky-500/[0.08] hover:border-sky-400/50'
                              : isLocalApp
                                ? 'border-amber-500/25 bg-amber-500/[0.05] hover:border-amber-400/50'
                                : 'border-white/[0.08] bg-white/[0.025] hover:border-[#6c8cd5]/45 hover:bg-white/[0.05]'
                        }`}
                      >
                        <a
                          href={m.url}
                          target={isLocalApp ? undefined : '_blank'}
                          rel={isLocalApp ? undefined : 'noopener noreferrer'}
                          title={isLocalApp ? 'Локальная ссылка — требуется установленный клиент приложения' : undefined}
                          className="flex min-w-0 flex-1 items-start gap-2"
                        >
                          <SiteFavicon hostname={m.domain || `${m.platform.toLowerCase()}.com`} size={18} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-white">{m.platform}</span>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                  isFound
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : isMentioned
                                      ? 'bg-sky-500/20 text-sky-300'
                                      : isLocalApp
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-white/[0.07] text-zinc-400'
                                }`}
                              >
                                {isFound ? 'Найден' : isMentioned ? 'Упомянут' : isLocalApp ? 'APP' : 'Открыть'}
                              </span>
                            </div>
                            {m.note && <div className="mt-0.5 line-clamp-2 text-[10.5px] text-zinc-400">{m.note}</div>}
                          </div>
                        </a>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onCopy(m.url, `${m.platform} ссылка`)}
                            title="Скопировать ссылку"
                            aria-label={`Скопировать ссылку ${m.platform}`}
                            className="rounded-md p-1 text-zinc-500 transition hover:bg-white/10 hover:text-white"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <a
                            href={m.url}
                            target={isLocalApp ? undefined : '_blank'}
                            rel={isLocalApp ? undefined : 'noopener noreferrer'}
                            title={isLocalApp ? 'Открыть в приложении (если установлено)' : 'Открыть ссылку'}
                            aria-label={`Открыть ${m.platform}`}
                            className="rounded-md p-1 text-zinc-500 transition hover:bg-white/10 hover:text-white"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Found Social & Dev Profiles Grid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                  <Globe className="h-3 w-3 text-[#8cb0f8]" /> Найденные профили ({socialFeed.profiles.length})
                </span>
              </div>
              {socialFeed.profiles.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-xs text-zinc-500">
                  {node.kind === 'PHONE'
                    ? 'Подтверждённых профилей пока нет. Ссылки выше помогают продолжить поиск вручную.'
                    : 'Нажмите «Проверить» сверху — провайдер просканирует 46 соцсетей и соберёт упоминания из поиска.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {socialFeed.profiles.map((p) => (
                    <div
                      key={p.url}
                      className="group flex flex-col justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 transition hover:border-[#6c8cd5]/45 hover:bg-white/[0.05]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <SiteFavicon hostname={p.hostname} size={20} />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">{p.platform}</div>
                            {p.name && <div className="truncate text-[10.5px] text-zinc-400">{p.name}</div>}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {onAddUrlToBoard && (
                            <button
                              type="button"
                              title="Добавить профиль на доску"
                              onClick={() => {
                                onAddUrlToBoard(p.url, node.id);
                                setAddedUrls((prev) => ({ ...prev, [p.url]: true }));
                              }}
                              className="rounded-md p-1 text-zinc-400 transition hover:bg-[#6c8cd5]/20 hover:text-white"
                            >
                              {addedUrls[p.url] ? <Check className="h-3 w-3 text-emerald-400" /> : <Plus className="h-3 w-3" />}
                            </button>
                          )}
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Открыть профиль"
                            className="rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                      {p.bio && <p className="line-clamp-2 text-[11px] leading-4 text-zinc-400">{p.bio}</p>}
                      <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                        <span className="truncate font-mono">{p.hostname}</span>
                        {p.followers !== undefined && (
                          <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-zinc-300">
                            {p.followers}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Web Search Mentions Feed */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                <Search className="h-3 w-3 text-emerald-400" /> Лента упоминаний в сети ({socialFeed.webMentions.length})
              </div>
              {socialFeed.webMentions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/[0.08] p-3 text-center text-[11px] text-zinc-500">
                  Упоминания в поисковиках загрузятся автоматически при нажатии «Проверить».
                </p>
              ) : (
                <div className="space-y-2">
                  {socialFeed.webMentions.map((m) => (
                    <div
                      key={m.url}
                      className="rounded-xl border border-white/[0.08] bg-[#16171e] p-3 transition hover:border-[#6c8cd5]/45"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <SiteFavicon hostname={m.domain} size={16} />
                          <span className="truncate font-mono text-[10.5px] text-zinc-400">{m.domain}</span>
                          {m.source && (
                            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                              {m.source}
                            </span>
                          )}
                        </div>
                        {onAddUrlToBoard && (
                          <button
                            type="button"
                            onClick={() => {
                              onAddUrlToBoard(m.url, node.id);
                              setAddedUrls((prev) => ({ ...prev, [m.url]: true }));
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] text-zinc-300 transition hover:border-[#6c8cd5]/50 hover:bg-[#6c8cd5]/20 hover:text-white"
                          >
                            {addedUrls[m.url] ? <Check className="h-2.5 w-2.5 text-emerald-400" /> : <Plus className="h-2.5 w-2.5" />}
                            На доску
                          </button>
                        )}
                      </div>
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 block text-[12.5px] font-semibold leading-snug text-[#9ebbf8] hover:text-white hover:underline"
                      >
                        {m.title}
                      </a>
                      {m.snippet && (
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-zinc-400">{m.snippet}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'overview' && (
          <>
            {/* Smart Parsed Intel Summary */}
            {(intelSummary.chips.length > 0 || intelSummary.highlights.length > 0) && (
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                    Главное по объекту
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('providers')}
                    className="font-mono text-[10px] text-zinc-400 transition hover:text-white"
                  >
                    Отчёты ({results.length}) →
                  </button>
                </div>

                {intelSummary.chips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {intelSummary.chips.map((chip) => (
                      <span
                        key={chip.id}
                        title={chip.title ?? chip.label}
                        className={cn(
                          'inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium',
                          drawerChipClasses(chip.tone),
                        )}
                      >
                        {chip.label}
                      </span>
                    ))}
                  </div>
                )}

                {intelSummary.highlights.length > 0 && (
                  <dl className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                    {intelSummary.highlights.slice(0, 6).map((h, i) => (
                      <div key={`${h.key}-${i}`} className="group/h flex items-start justify-between gap-3 py-2.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <dt className="flex items-center gap-1.5 font-mono text-[9.5px] text-zinc-500">
                            <span>{h.label}</span>
                            <span className="rounded bg-white/[0.05] px-1 text-[8.5px] text-zinc-400">
                              {shortProviderName(h.provider)}
                            </span>
                          </dt>
                          <dd className="mt-1 break-words font-mono text-[11.5px] leading-relaxed text-zinc-100">
                            {(() => {
                              const safeHref = safeHttpUrl(h.href);
                              return safeHref ? (
                                <a
                                  href={safeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#98aee2] underline decoration-[#6c8cd5]/50 hover:text-white"
                                >
                                  {h.value}
                                </a>
                              ) : (
                                h.value
                              );
                            })()}
                          </dd>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCopy(h.href ?? h.value, h.label)}
                          title="Скопировать значение"
                          className="mt-0.5 shrink-0 rounded p-1 text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-white group-hover/h:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6c8cd5]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}

            {/* Detected Tech Stack (Wappalyzer-compatible with official logos) */}
            {techStack.length > 0 && (
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                    Технологический стек
                  </span>
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                    {techStack.length}
                  </span>
                </div>
                <TechStackGrid items={techStack} />
              </div>
            )}

            {/* External Quick Links */}
            {externalQuickLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {externalQuickLinks.map((lnk) => {
                  const safeHref = safeHttpUrl(lnk.href);
                  if (!safeHref) return null;
                  return (
                    <a
                      key={lnk.label}
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Открыть ${node.label} в ${lnk.label}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white"
                    >
                      <SiteFavicon hostname={lnk.host} size={13} />
                      <span>{lnk.label}</span>
                      <ExternalLink className="h-2.5 w-2.5 text-zinc-500" />
                    </a>
                  );
                })}
              </div>
            )}

            {/* Editable Case Note */}
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Заметка</span>
                {onUpdateEntity && !editingNotes && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotesDraft(node.notes ?? '');
                      setEditingNotes(true);
                    }}
                    className="inline-flex items-center gap-1 text-[10.5px] text-zinc-400 transition hover:text-white"
                  >
                    <Pencil className="h-3 w-3" /> {node.notes ? 'Изменить' : 'Добавить'}
                  </button>
                )}
              </div>
              {editingNotes ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Комментарий аналитика по этому объекту..."
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0f0f13] p-2 text-xs text-zinc-100 outline-none focus:border-[#6c8cd5]"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingNotes(false)}
                      className="rounded-lg border border-white/[0.08] px-2.5 py-1 text-[11px] text-zinc-400 hover:text-white"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      disabled={savingNotes}
                      onClick={() => void saveNotesEdit()}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#5c7ec9] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#6d8fd9] disabled:opacity-50"
                    >
                      {savingNotes && <Loader2 className="h-3 w-3 animate-spin" />}
                      Сохранить
                    </button>
                  </div>
                </div>
              ) : node.notes ? (
                <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-zinc-200">{node.notes}</p>
              ) : (
                <p className="mt-1 text-[11px] text-zinc-500">Заметок пока нет.</p>
              )}
            </div>

            {/* Connected neighbors */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                <Link2 className="h-3 w-3" /> Связанные объекты на доске ({neighbors.length})
              </div>
              {neighbors.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/[0.08] p-3.5 text-center text-xs text-zinc-500">
                  Связей пока нет. Нажмите «Проверить» или «Pivot», чтобы найти связанные объекты.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {neighbors.map((nb, idx) => (
                    <button
                      key={`${nb.peer.id}-${idx}`}
                      type="button"
                      onClick={() => onSelectNode(nb.peer.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-left transition hover:border-white/[0.16] hover:bg-white/[0.05]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[9.5px] text-zinc-400">
                            {nb.peer.kind}
                          </span>
                          <span className="truncate font-mono text-[10px] text-[#98aee2]">
                            {nb.direction === 'out' ? `→ ${nb.relation}` : `← ${nb.relation}`}
                          </span>
                        </div>
                        <p className="mt-0.5 break-all font-mono text-xs font-medium text-zinc-100">
                          {nb.peer.label}
                        </p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Findings preview */}
            {findings.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3 w-3 text-amber-400" /> Ключевые находки ({findings.length})
                  </span>
                  <button type="button" onClick={() => setTab('findings')} className="text-zinc-400 hover:text-white">
                    Все →
                  </button>
                </div>
                {findings.slice(0, 3).map((f) => (
                  <div key={f.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-zinc-100">
                        {f.title.replace(/^INFO signal from\s+/i, '').replace(/^signal from\s+/i, '')}
                      </span>
                      <span className={cn('shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium', severityBadgeClasses(f.severity))}>
                        {f.severity}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-[11px] leading-4 text-zinc-400">{f.description}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'providers' && (
          <div className="space-y-2">
            {results.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">
                Отчётов провайдеров пока нет. Нажмите «Проверить» сверху.
              </p>
            ) : (
              results.map((r) => {
                const rows = flattenEntries(r.data);
                const isOpen = expandedProviders[r.id] ?? results.length <= 3;
                const showRaw = Boolean(rawProviders[r.id]);
                return (
                  <div key={r.id} className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#17171d]">
                    <button
                      type="button"
                      onClick={() => setExpandedProviders((p) => ({ ...p, [r.id]: !isOpen }))}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-white/[0.03]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        )}
                        <Database className="h-3.5 w-3.5 shrink-0 text-[#98aee2]" />
                        <span className="truncate font-mono text-xs font-semibold text-white">{r.provider}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] text-zinc-500">{rows.length} пол.</span>
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold',
                            r.status === 'OK'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300',
                          )}
                        >
                          {r.status}
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-white/[0.06] px-3 py-2.5 text-xs">
                        <div className="mb-2 flex items-center justify-between text-[10px]">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setRawProviders((p) => ({ ...p, [r.id]: false }))}
                              className={!showRaw ? 'font-medium text-white underline' : 'text-zinc-500 hover:text-zinc-300'}
                            >
                              Structured
                            </button>
                            <button
                              type="button"
                              onClick={() => setRawProviders((p) => ({ ...p, [r.id]: true }))}
                              className={showRaw ? 'font-medium text-white underline' : 'text-zinc-500 hover:text-zinc-300'}
                            >
                              Raw JSON
                            </button>
                          </div>
                          <span className="font-mono text-zinc-500">{r.durationMs}ms</span>
                        </div>

                        {r.error ? (
                          <p className="font-mono text-[11px] text-rose-300">{r.error}</p>
                        ) : showRaw ? (
                          <pre className="wb-scroll max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#0f0f13] p-2 font-mono text-[10.5px] text-zinc-300">
                            {JSON.stringify(r.data ?? {}, null, 2)}
                          </pre>
                        ) : rows.length === 0 ? (
                          <p className="text-[11px] text-zinc-500">Нет структурированных полей</p>
                        ) : (
                          <dl className="space-y-1.5">
                            {rows.map(([k, v], i) => (
                              <div
                                key={`${k}-${i}`}
                                className="group/item flex items-start justify-between gap-2 border-b border-white/[0.04] pb-1 last:border-0"
                              >
                                <div className="min-w-0 flex-1">
                                  <dt className="font-mono text-[9.5px] text-zinc-500">{k}</dt>
                                  <dd className="mt-0.5 break-all font-mono text-[11px] text-zinc-200">
                                    {(() => {
                                      const safeVal = safeHttpUrl(v);
                                      return safeVal ? (
                                        <a
                                          href={safeVal}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[#98aee2] underline hover:text-white"
                                        >
                                          {v}
                                        </a>
                                      ) : (
                                        v
                                      );
                                    })()}
                                  </dd>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onCopy(v, k)}
                                  title="Скопировать значение"
                                  className="shrink-0 rounded p-1 text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-white group-hover/item:opacity-100"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </dl>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'findings' && (
          <div className="space-y-2">
            {findings.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">Находок риска для этой карточки нет.</p>
            ) : (
              findings.map((f) => (
                <div key={f.id} className="rounded-xl border border-white/[0.08] bg-[#17171d] p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{f.title}</span>
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                      {f.severity} · {f.score}
                    </span>
                  </div>
                  <p className="break-words text-[11px] leading-4 text-zinc-400">{f.description}</p>
                  <div className="font-mono text-[10px] text-zinc-500">Источник: {f.source}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
