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
  Link2,
  Loader2,
  Radar,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { GraphEdge, GraphNode } from '@/lib/api';
import { CryptoLogo, CryptoNetworkPill, resolveNodeCryptoNetworks } from './crypto-badge';
import { GeminiStarIcon } from './ai-analyst-modal';
import { flattenEntries } from './whiteboard-geometry';
import { cn } from '@/lib/utils';

export function EntityInspectorDrawer({
  node,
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
  onCopy,
  onClose,
}: {
  node: GraphNode;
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
  onCopy: (text: string, label?: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'overview' | 'providers' | 'findings'>('overview');
  const [expandedProviders, setExpandedProviders] = useState<Record<string, boolean>>({});
  const [rawProviders, setRawProviders] = useState<Record<string, boolean>>({});
  const [copiedMain, setCopiedMain] = useState(false);

  const isCrypto = node.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(node.label);
  const cryptoNet = useMemo(
    () => (isCrypto ? resolveNodeCryptoNetworks(node.label, node.results).primary : null),
    [isCrypto, node.label, node.results],
  );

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
      className="wb-card animate-fade-up absolute bottom-20 right-[72px] top-14 z-40 flex w-[410px] max-w-[calc(100%-5.5rem)] flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#131318]/98 shadow-[0_24px_80px_rgba(0,0,0,0.88)] backdrop-blur-xl select-text"
    >
      {/* Header */}
      <div className="border-b border-white/[0.08] px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {cryptoNet && <CryptoLogo network={cryptoNet.id} size={16} />}
            <span className="rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#bacaee]">
              {node.kind === 'CRYPTO_WALLET' ? 'WALLET' : node.kind}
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

        {/* Full untruncated entity value + copy */}
        <div className="mt-2.5 flex items-start justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0f0f13] px-3 py-2">
          <p className="min-w-0 flex-1 break-all font-mono text-[13px] font-semibold leading-5 text-white">
            {node.label}
          </p>
          <button
            type="button"
            onClick={copyMainValue}
            title="Скопировать полное значение"
            className="mt-0.5 shrink-0 rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            {copiedMain ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Quick Actions */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isEnriching}
            onClick={() => onEnrich(node.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6c8cd5] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#7d9ce0] disabled:opacity-50"
          >
            {isEnriching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Проверить
          </button>
          <button
            type="button"
            onClick={() => onPivot(node.id)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-amber-300 transition hover:bg-amber-400/15"
          >
            <Zap className="h-3.5 w-3.5" /> Pivot
          </button>
          {isCrypto && (
            <button
              type="button"
              onClick={() => onOpenCryptoTrace(node)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/25"
            >
              <Radar className="h-3.5 w-3.5" /> Трек / Потоки
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenPlaybook(node)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1.5 text-[11px] text-zinc-200 transition hover:bg-white/[0.08]"
          >
            <GitBranch className="h-3.5 w-3.5 text-[#98aee2]" /> Плейбук
          </button>
          <button
            type="button"
            onClick={() => onPinToAi(node)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1.5 text-[11px] text-zinc-200 transition hover:bg-white/[0.08]"
          >
            <GeminiStarIcon className="h-3 w-3" /> В AI
          </button>
          <Link
            href={`/entities/${node.id}`}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-white/[0.08] px-2 py-1.5 text-[11px] text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            Досье <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-white/[0.07] bg-[#16161c] px-4 py-1.5 text-xs">
        {(
          [
            ['overview', `Обзор (${neighbors.length})`],
            ['providers', `Провайдеры (${results.length})`],
            ['findings', `Находки (${findings.length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={cn(
              'rounded-lg px-2.5 py-1 text-[11px] font-medium transition',
              tab === k ? 'bg-[#6c8cd5]/20 text-white' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200',
            )}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="wb-scroll flex-1 overflow-y-auto p-4 space-y-4">
        {tab === 'overview' && (
          <>
            {node.notes && (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Заметка</div>
                <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-zinc-200">{node.notes}</p>
              </div>
            )}

            {/* Connected neighbors */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                <Link2 className="h-3 w-3" /> Связанные объекты на доске ({neighbors.length})
              </div>
              {neighbors.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-xs text-zinc-500">
                  Связей пока нет. Нажмите «Проверить» или «Pivot», чтобы найти связанные объекты.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {neighbors.map((nb, idx) => (
                    <button
                      key={`${nb.peer.id}-${idx}`}
                      type="button"
                      onClick={() => onSelectNode(nb.peer.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-left transition hover:border-[#6c8cd5]/40 hover:bg-[#6c8cd5]/[0.07]"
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
                  <button type="button" onClick={() => setTab('findings')} className="text-[#98aee2] hover:text-white">
                    Все →
                  </button>
                </div>
                {findings.slice(0, 3).map((f) => (
                  <div key={f.id} className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{f.title}</span>
                      <span className="font-mono text-[10px] text-amber-300">{f.severity}</span>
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
                                    {/^https?:\/\/\S+$/i.test(v) ? (
                                      <a
                                        href={v}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#98aee2] underline hover:text-white"
                                      >
                                        {v}
                                      </a>
                                    ) : (
                                      v
                                    )}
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
